// Add one real photo through the photo tile of a screen, retry it once if the first upload fails, and wait until it is sent.
const assert=require('node:assert/strict');
module.exports=async function dayPhoto(box){
 const page=box.page(),photos=box.locator('.pd-photo:not(.is-add)'),expected=await photos.count()+1;
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=4;c.getContext('2d').fillRect(0,0,4,4);return c.toDataURL('image/png').split(',')[1];});
 await box.locator('[data-waste-photo-input="gallery"]').setInputFiles({name:'waste.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await photos.nth(expected-1).waitFor();await box.locator('.pd-photo.is-loading').waitFor({state:'detached'});
 const retry=box.locator('.pd-photo.is-error button:not(.pd-photo-remove)');
 if(await retry.count())await retry.click();
 await box.locator('.pd-photo.is-done').nth(expected-1).waitFor();
 assert.equal(await photos.count(),expected);assert.equal(await box.locator('.pd-photo.is-done img').count(),expected,'Every sent photo shows its picture');
};
