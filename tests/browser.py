"""Independent black-box CSV oracle. Requires Playwright and system Chromium."""
import csv
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import math
from pathlib import Path
import shutil
import struct
import tempfile
import threading
import zlib

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def fixture():
    # Independent grayscale PNG, no shared JS renderer or coordinate routines.
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))

    def pixel(x, y):
        if 210 <= x < 310 and 218 <= y < 222:
            return 255
        d = math.hypot(x + .5 - 160, y + .5 - 100)
        return round(40 + 160 * min(1, max(0, 32.5 - d)))

    raw = b''.join(b'\0' + bytes(pixel(x, y) for x in range(320)) for y in range(240))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 320, 240, 8, 0, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


def test(page, folder):
    def click(selector):
        page.locator(selector).click()

    def export(ext):
        click('#export')
        with page.expect_download() as response:
            click('#' + ext)
        file = folder / ('strata.' + ext)
        response.value.save_as(file)
        if ext == 'csv':
            with file.open(encoding='utf-8-sig') as f:
                return list(csv.DictReader(f))
        return json.loads(file.read_text())

    def upload(file):
        with page.expect_file_chooser() as chooser:
            click('#open')
        chooser.value.set_files(file)

    def drag(x, y, X, Y):
        box = page.locator('canvas').bounding_box()
        w, h = box['width'], box['height']
        z = min((w - 28)/320, (h - 28)/240)
        left, top = box['x'] + (w-320*z)/2, box['y'] + (h-240*z)/2
        page.mouse.move(left+x*z, top+y*z)
        page.mouse.down()
        page.mouse.move(left+X*z, top+Y*z, steps=5)
        page.mouse.up()

    page.on('dialog', lambda dialog: dialog.accept())
    expect(page.locator('.record')).to_have_count(3)
    rows = export('csv')
    assert [r['status'] for r in rows] == ['Supported','Supported','Review']
    assert all(r['outside_simulation']=='true' for r in rows)
    for r in rows:
        print('SEM', r['id'], 'seed / fit nm', round(float(r['input_span_px'])*500/426,2),
              round(float(r['value']),2),r['status'])
    click('.record:nth-child(2)')
    click('#convert')
    expect(page.locator('#manualU')).to_be_visible()
    click('#undo')
    click('#overlay')
    expect(page.locator('#overlay')).to_have_text('Show marks')
    png = folder / 'disk.png'
    png.write_bytes(fixture())
    upload(png)
    expect(page.locator('#name')).to_have_text('disk.png')
    expect(page.locator('[data-mode=fit]')).to_be_disabled()
    drag(210,220,310,220)
    page.fill('#length','50')
    page.select_option('#unit','µm')
    page.fill('#referenceU','1')
    page.fill('#pickU','0.5')
    click('#form .primary')
    drag(10,30,50,30)
    expect(page.locator('#toast')).to_contain_text('Too few')
    expect(page.locator('.record')).to_have_count(0)
    drag(130,100,190,100)
    expect(page.locator('.record')).to_have_count(1)
    click('[data-mode=span]')
    drag(128,100,186,100)
    drag(186,100,189,100)
    drag(189,100,192,100)
    expect(page.locator('.record')).to_have_count(2)
    page.fill('#manualU','0.8')
    page.press('#manualU','Tab')
    click('#undo')
    click('#undo')
    prior = export('csv')
    assert abs(float(prior[1]['input_span_px'])-61)<.6
    click('#redo')
    click('#redo')
    expect(page.locator('#saved')).to_contain_text('Saved')
    page.reload()
    expect(page.locator('.record')).to_have_count(2)
    fitted, manual = export('csv')
    for r in (fitted, manual):
        assert r['unit']=='µm' and abs(float(r['value'])-32)<.45
        assert abs(float(r['ref_px'])-100)<.6
        print('PNG', r['kind'], round(float(r['value']),3),'±',round(float(r['u_combined']),3))
    d = float(fitted['value'])
    assert abs(float(fitted['disk_area_unit2'])-math.pi*d*d/4)<1e-7
    assert abs(float(fitted['u_area_unit2'])-math.pi*d*float(fitted['u_combined'])/2)<1e-7
    L, D = float(manual['ref_px']),float(manual['input_span_px'])
    variance = (D/L)**2 + 2*(50*.8/L)**2 + 2*(50*D*.5/L**2)**2
    assert abs(float(manual['u_combined'])**2-variance)<1e-8
    assert manual['disk_area_unit2']==''
    p = export('json')
    assert len(p['history'])==7 and p['cursor']==6
    click('#reference')
    page.fill('#length','100')
    click('#form .primary')
    doubled = export('csv')
    for row, before in zip(doubled,[fitted,manual]):
        assert abs(float(row['value'])-2*float(before['value']))<1e-7
    click('#remove')
    expect(page.locator('.record')).to_have_count(1)
    upload(folder/'strata.json')
    expect(page.locator('.record')).to_have_count(2)
    assert export('csv')==[fitted,manual]
    p['history'][1]['cal']['unit']='<img>'
    bad = folder/'bad.json'
    bad.write_text(json.dumps(p))
    upload(bad)
    expect(page.locator('#toast')).to_contain_text('Check reference')
    p['history'][1]['cal']['unit']='µm'
    p['history'][2]['rows'][0]['points']=[10,30,50,30]
    bad.write_text(json.dumps(p))
    upload(bad)
    expect(page.locator('#toast')).to_contain_text('Too few edges')
    assert export('csv')==[fitted,manual]
    page.set_viewport_size({'width':375,'height':780})
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    click('#in')
    click('#fitView')
    click('#about')
    expect(page.locator('#guide')).to_be_visible()
    print('History, recalibration, project integrity, mobile and CSV checks passed')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as p, tempfile.TemporaryDirectory() as folder:
            browser=p.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'))
            page=browser.new_page(viewport={'width':1280,'height':840})
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(f'http://127.0.0.1:{server.server_port}')
            test(page,Path(folder))
            assert not errors, errors
            browser.close()
        server.shutdown()
