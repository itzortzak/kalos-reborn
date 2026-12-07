import { test, expect } from '@playwright/test';

test('live CheerpJ launcher enters Java application path with real seed', async ({page}) => {
  const failures=[];
  const errors=[];
  page.on('requestfailed',r=>failures.push(r.url()+' '+r.failure()?.errorText));
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/app.html');
  await expect(page.locator('#status-line')).toContainText('Έτοιμο');
  const seedResponse=page.waitForResponse(r=>r.url().includes('/runtime/runtime-seed.zip')&&r.ok(),{timeout:240000});
  await page.locator('#launch-button').click();
  await seedResponse;
  await expect.poll(async()=>await page.evaluate(()=>{
    const state=typeof APP_STATE!=='undefined'?APP_STATE:null;
    return Boolean(state?.initialized&&state.displayCreated&&!state.completedSession);
  }),{timeout:240000,message:'Real runtime initialized and display created'}).toBe(true);
  await expect(page.locator('#display .placeholder')).toHaveCount(0);
  await expect(page.locator('#status-line')).toContainText('Εκκίνηση της πλήρους εφαρμογής');
  // Give synchronous launch errors a chance to surface; this does not assert
  // correct morphology or that all Swing interactions are usable.
  await page.waitForTimeout(5000);
  expect(await page.locator('#status-line').textContent()).not.toContain('απέτυχε');
  expect(await page.evaluate(()=>APP_STATE.completedSession)).toBe(false);
  console.log('Runtime network failures:',JSON.stringify(failures));
  console.log('Browser page errors:',JSON.stringify(errors));
  console.log('Actual Java launch path reached; human Swing interaction test still required.');
});
