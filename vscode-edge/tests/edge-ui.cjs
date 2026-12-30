const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const ext = path.resolve(__dirname,'../edge');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'superbed-edge-test-'));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/1kAAAAASUVORK5CYII=', 'base64');
(async()=>{
 const context=await chromium.launchPersistentContext(temp,{headless:true,executablePath:'/usr/bin/chromium',args:[
    '--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext,
    '--host-resolver-rules=MAP api.superbed.cc 127.0.0.1,MAP api.superbed.cn 127.0.0.1'
 ]});
 try{
    let worker=context.serviceWorkers()[0];
    if(!worker)worker=await context.waitForEvent('serviceworker',{timeout:10000});
    const id=new URL(worker.url()).hostname;
    let count=0;
    await context.route(/https:\/\/api\.superbed\.(cc|cn)\/api\/v1\/upload\//,async route=>{
      count++;
      assert.equal(route.request().url(),'https://api.superbed.cc/api/v1/upload/');
      assert.equal(route.request().headers()['x-api-key'],'synthetic-test-key');
      assert.ok(route.request().postDataBuffer().includes(Buffer.from('name="files"; filename="test.png"')));
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true,succeed:1,failed:0,files:[{id:'synthetic-id',url:'https://images.example.org/test.png'}]})});
    });
    const page=await context.newPage();
    await page.goto('chrome-extension://'+id+'/uploader.html');
    await page.getByText('No API key saved for this region.',{exact:false}).waitFor();
    assert.equal(await page.locator('#upload').isEnabled(),false);
    // Capture genuine extension UI without secrets, results or customer data for listing preparation.
    await page.setViewportSize({width:1000,height:1200});
    await page.screenshot({path:path.resolve(__dirname,'../dist/edge-uploader-ui.png'),fullPage:true});
    await page.locator('#key').fill('synthetic-test-key');
    await page.locator('#save').click();
    await page.getByText('API key saved for this session.',{exact:false}).waitFor();
    assert.equal(await page.locator('#key').inputValue(),'');
    await page.locator('#files').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png});
    assert.equal(await page.locator('#upload').isEnabled(),true);
    assert.equal(count,0,'selection alone did not upload');
    await page.locator('#upload').click();
    await page.getByText('1 uploaded; 0 failed.',{exact:true}).waitFor({timeout:15000});
    assert.equal(count,1);
    assert.equal(await page.locator('#output').inputValue(),'https://images.example.org/test.png');
    await page.locator('#format').selectOption('markdown');
    assert.equal(await page.locator('#output').inputValue(),'![test.png](<https://images.example.org/test.png>)');
    await page.locator('#region').selectOption('china');
    await page.getByText('No API key saved for this region.',{exact:false}).waitFor();
    await page.locator('#region').selectOption('international');
    await page.getByText('API key saved for this session.',{exact:false}).waitFor();
    await page.locator('#forget').click();
    await page.getByText('No API key saved for this region.',{exact:false}).waitFor();
    console.log('Chromium extension UI: activated, native file picker selection, explicit upload with intercepted HTTPS request, direct URL and Markdown output, region isolation and key forget PASS');
 } finally {await context.close(); fs.rmSync(temp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
