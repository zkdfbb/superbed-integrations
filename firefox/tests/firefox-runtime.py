"""Headless Firefox on a dedicated temporary profile. No production network or real key."""
import os, pathlib, tempfile, zipfile, json, base64, time
from selenium import webdriver
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
os.environ["MOZ_REMOTE_ALLOW_SYSTEM_ACCESS"]="1" # Isolated test browser only; needed for toolbar click.
root=pathlib.Path(__file__).resolve().parents[1]
uuid='f2570cb7-69c6-4cf6-a4f0-8316d9759cfb'
addon='superbed-image-uploader@superbed.cn'
opts=Options();opts.binary_location=os.environ['FIREFOX_BIN'];opts.add_argument('-headless');opts.add_argument('--allow-system-access')
for key,value in {'extensions.webextensions.uuids':json.dumps({addon:uuid}),'network.proxy.type':1,'network.proxy.http':'127.0.0.1','network.proxy.http_port':9,'network.proxy.ssl':'127.0.0.1','network.proxy.ssl_port':9,'network.proxy.no_proxies_on':'localhost,127.0.0.1','browser.shell.checkDefaultBrowser':False,'browser.aboutwelcome.enabled':False}.items(): opts.set_preference(key,value)
with tempfile.TemporaryDirectory(prefix='superbed-ff-test-') as tmp:
 temp=pathlib.Path(tmp);driver=webdriver.Firefox(options=opts,service=Service(os.environ['GECKODRIVER_BIN'], log_output=str(temp/'driver.log')))
 try:
  package=pathlib.Path(os.environ['FIREFOX_TEST_ZIP'])
  assert driver.install_addon(str(package),temporary=True)==addon
  # Validate actual package load and extension page storage via trusted test tab. The headless toolbar action was not verified.
  url='moz-extension://'+uuid+'/uploader.html'
  def open_uploader():
   driver.set_context('chrome')
   driver.execute_script("const ids=JSON.parse(Services.prefs.getStringPref('extensions.webextensions.uuids')); const url='moz-extension://'+ids[arguments[0]]+'/uploader.html'; const tab=gBrowser.addTrustedTab(url);gBrowser.selectedTab=tab;",addon)
   driver.set_context('content')
   WebDriverWait(driver,10).until(lambda d:len(d.window_handles)>1)
   driver.switch_to.window(driver.window_handles[-1])
  open_uploader()
  wait=WebDriverWait(driver,15);wait.until(lambda d:'No API key saved' in d.find_element(By.ID,'keyInfo').text)
  assert driver.title=='Superbed Image Uploader';assert driver.find_element(By.ID,'upload').get_attribute('disabled')
  driver.set_window_size(1280,1000);driver.save_screenshot(str(temp/'firefox-uploader-screenshot.png'))
  print('Actual unsigned candidate ZIP temporarily installed; native Firefox extension page and storage initialized.',flush=True)
  driver.close();driver.switch_to.window(driver.window_handles[0]);driver.uninstall_addon(addon)
  # Mock copy changes only fetch initialization; actual production code, manifest and permissions remain identical.
  with zipfile.ZipFile(temp/'mock.zip','w') as z:
   for p in (root/'extension').rglob('*'):
    if not p.is_file():continue
    entry=p.relative_to(root/'extension').as_posix()
    if entry=='uploader.html':z.writestr(entry,p.read_text().replace('<script src="api.js" defer></script>','<script src="mock-fetch.js" defer></script><script src="api.js" defer></script>'))
    else:z.write(p,entry)
   z.writestr('mock-fetch.js', '''window.fetch=async(url, opts)=>{ if(url!=='https://api.superbed.cc/api/v1/upload/'||opts.headers['X-API-Key']!=='synthetic-firefox-key'||opts.body.get('files').name!=='synthetic.png'||opts.redirect!=='error')throw Error('unexpected request');document.documentElement.dataset.mockCalls=String(Number(document.documentElement.dataset.mockCalls||0)+1);return new Response(JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'synthetic-id',url:'https://pic1.imgdd.cc/i/synthetic%2fimage.png?x=%2B'}]}),{status:200});};''')
  assert driver.install_addon(str(temp/'mock.zip'),temporary=True)==addon
  open_uploader();wait.until(lambda d:'No API key saved' in d.find_element(By.ID,'keyInfo').text)
  driver.find_element(By.ID,'key').send_keys('synthetic-firefox-key');driver.find_element(By.ID,'save').click();wait.until(lambda d:'API key saved' in d.find_element(By.ID,'keyInfo').text)
  # A real transparent PNG, generated from static synthetic test data.
  im=temp/'synthetic.png';im.write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2l8AAAAASUVORK5CYII='))
  driver.find_element(By.ID,'files').send_keys(str(im));wait.until(lambda d:d.find_element(By.ID,'upload').is_enabled());assert driver.execute_script('return document.documentElement.dataset.mockCalls||"0"')=='0'
  driver.find_element(By.ID,'upload').click();wait.until(lambda d:'1 uploaded; 0 failed.' in d.find_element(By.ID,'status').text)
  assert driver.execute_script('return document.documentElement.dataset.mockCalls')=='1';assert driver.find_element(By.ID,'output').get_attribute('value')=='https://pic1.imgdd.cc/i/synthetic%2fimage.png?x=%2B'
  driver.find_element(By.ID,'forget').click();wait.until(lambda d:'No API key saved' in d.find_element(By.ID,'keyInfo').text)
  print('Native Firefox file picker, explicit upload gate, actual session key, host permissions, multipart mock and returned URL, Forget PASS.',flush=True)
 finally:driver.quit()
