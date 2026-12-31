// Server-only Cloudflare Pages Function for the existing Chalk & Roots Payment Link.
// The ZIP and Stripe key live in private bindings, never in the public repository.
const PAYMENT_LINK = 'plink_1UsURkLJq20Kt2rCnznQUUkm';
const DOWNLOAD_PATH = '/download/morpheme-mastery';
const ZIP_KEY = 'morpheme-mastery-v1.zip.b64';
const ZIP_FILENAME = 'Chalk_Roots_Morpheme_Mastery_Premium_Pack.zip';
const ZIP_SHA256 = 'e40048ff0ae12681763c969a3b8bc9c9fa54e557edfe755c994b3e23119d4384';
const ZIP_SIZE = 78131;
const COOKIE = 'cr_morpheme_receipt';
const SESSION_RE = /^cs_live_[A-Za-z0-9]{20,512}$/;
const BASE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
};
function cookieValue(request) {
  const raw = request.headers.get('Cookie') || '';
  return raw.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE + '='))?.slice(COOKIE.length+1) || '';
}
function page(status, title, body, extra='') {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Chalk &amp; Roots</title><style>body{margin:0;background:#e5ecd6;color:#253c31;font:17px system-ui,sans-serif}header{padding:24px;background:#294739;color:#f8edd1;text-align:center;font-weight:700;letter-spacing:.08em}main{max-width:610px;margin:55px auto;padding:24px 30px;background:#f7eed8;border:1px solid #adc09d;border-radius:20px;box-shadow:0 10px 40px #263d3120}h1{font:700 2.2rem Georgia,serif;color:#a04a2a;margin:0 0 15px}p{line-height:1.6}a{color:#28533e}a.button{display:inline-block;background:#a04a2a;color:#fff7df;padding:13px 21px;border-radius:10px;text-decoration:none;font-weight:bold}footer{max-width:610px;margin:20px auto;text-align:center}@media(max-width:650px){main{margin:24px 14px;padding:22px}footer{padding:0 14px}}</style></head><body><header>CHALK &amp; ROOTS · VOCABULARY UNLOCKED</header><main><h1>${title}</h1>${body}${extra}</main><footer><a href="/resource-hub/">Chalk &amp; Roots Resource Hub</a></footer></body></html>`;
  return new Response(html,{status,headers:{...BASE_HEADERS,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}});
}
function notReady(){return page(503,'Download temporarily unavailable','<p>We cannot verify your purchase right now. Please try again shortly. If you already paid, do not pay again. Contact <a href="mailto:chalkandroots@gmail.com">chalkandroots@gmail.com</a> with your Stripe receipt.</p>');}
function blocked(){return page(403,'Purchase verification required','<p>Open the download page from your completed Morpheme Mastery Stripe checkout. If you already paid and need help, contact <a href="mailto:chalkandroots@gmail.com">chalkandroots@gmail.com</a> with your receipt.</p>');}
async function verifyStripe(id,env,fetcher=fetch) {
  const key=env.STRIPE_MORPHEME_READ_KEY;
  if (typeof key!=='string'||!/^rk_live_[A-Za-z0-9]+$/.test(key)) return {result:'unavailable'};
  let response;
  try {
    response=await fetcher(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`,{headers:{Authorization:`Bearer ${key}`},redirect:'error',cache:'no-store'});
  } catch {return {result:'unavailable'};}
  if(response.status===404)return {result:'denied'};
  if(!response.ok)return {result:'unavailable'};
  let session;try{session=await response.json();}catch{return {result:'unavailable'};}
  if(session.id!==id||session.livemode!==true||session.payment_link!==PAYMENT_LINK||session.mode!=='payment')return {result:'denied'};
  if(session.status!=='complete'||session.payment_status!=='paid')return {result:'pending'};
  // The exact Payment Link fixes product and quantity. Support Stripe adaptive pricing
  // (non-USD charges) while guarding against accidentally setting a USD price below $5.
  if(!Number.isSafeInteger(session.amount_total)||session.amount_total<=0||typeof session.currency!=='string'||(session.currency==='usd'&&session.amount_total<500))return {result:'denied'};
  return {result:'paid'};
}
async function getArchive(env){
  if(!env.PAID_DOWNLOADS)return null;
  let b64;try{b64=await env.PAID_DOWNLOADS.get(ZIP_KEY);}catch{return null;}
  if(typeof b64!=='string'||b64.length!==104176)return null;
  try{
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    if(bytes.length!==ZIP_SIZE)return null;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(hash!==ZIP_SHA256)return null;
    return bytes;
  }catch{return null;}
}

// The public catalog uses this entry point so nobody is sent to a live
// Payment Link until the owner has completed and verified paid fulfillment.
const CHECKOUT_URL = 'https://buy.stripe.com/4gM00k4USclN1IC3Qg3cc04';
const SUCCESS_URL = 'https://chalkandroots.com/download/morpheme-mastery?session_id={CHECKOUT_SESSION_ID}';
function checkoutClosed(){
  return page(503,'Morpheme Mastery checkout is not open yet',
    '<p>The $5 premium vocabulary pack is listed, but secure download delivery is not ready. No payment has been taken here.</p><p><a class="button" href="/free/cognate-connect/">Explore the free Cognate Connect activity</a></p>');
}
async function checkoutReady(env, fetcher=fetch) {
  const key=env.STRIPE_MORPHEME_READ_KEY;
  // Enable only after the delivery configuration and fulfillment events have
  // been verified by the owner. Never put the restricted key in GitHub.
  if(env.MORPHEME_CHECKOUT_READY!=='1'||typeof key!=='string'||!/^rk_live_[A-Za-z0-9]+$/.test(key))return false;
  if(!await getArchive(env))return false;
  try{
    const headers={Authorization:'Bearer '+key};
    const options={headers,redirect:'error',cache:'no-store'};
    const linkResponse=await fetcher('https://api.stripe.com/v1/payment_links/'+encodeURIComponent(PAYMENT_LINK),options);
    if(!linkResponse.ok)return false;
    const link=await linkResponse.json();
    if(link.id!==PAYMENT_LINK||link.active!==true||link.livemode!==true||
       link.url!==CHECKOUT_URL||link.after_completion?.type!=='redirect'||
       link.after_completion?.redirect?.url!==SUCCESS_URL)return false;
    // Confirm the same restricted key can read Checkout Sessions. Do not
    // retain, expose or use any customer/session data from this permission check.
    const sessionsResponse=await fetcher('https://api.stripe.com/v1/checkout/sessions?limit=1&payment_link='+encodeURIComponent(PAYMENT_LINK),options);
    return sessionsResponse.ok;
  }catch{return false;}
}

export async function onRequest(context) {
  const {request,env}=context;
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:{...BASE_HEADERS,Allow:'GET'}});
  const url=new URL(request.url);
  if(url.searchParams.get('checkout')==='1'){
    if(!await checkoutReady(env))return checkoutClosed();
    return new Response(null,{status:303,headers:{...BASE_HEADERS,Location:CHECKOUT_URL}});
  }
  const fromStripe=url.searchParams.has('session_id');
  const id=fromStripe?url.searchParams.get('session_id'):cookieValue(request);
  if(!id||!SESSION_RE.test(id))return blocked();
  const verified=await verifyStripe(id,env);
  if(verified.result==='unavailable')return notReady();
  if(verified.result==='denied')return blocked();
  if(verified.result==='pending')return page(409,'Payment still being confirmed','<p>Your payment has not yet cleared. Refresh this page shortly. Do not pay again. Contact <a href="mailto:chalkandroots@gmail.com">chalkandroots@gmail.com</a> if you need help.</p>');
  // Check ZIP readiness before accepting the receipt. No public file location exists.
  const bytes=await getArchive(env);
  if(!bytes)return notReady();
  if(fromStripe){
    return new Response(null,{status:303,headers:{...BASE_HEADERS,Location:DOWNLOAD_PATH,'Set-Cookie':`${COOKIE}=${id}; Path=${DOWNLOAD_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`}});
  }
  if(url.searchParams.get('download')==='1')return new Response(bytes,{status:200,headers:{...BASE_HEADERS,'Content-Type':'application/zip','Content-Disposition':`attachment; filename="${ZIP_FILENAME}"`,'Content-Length':String(bytes.length)}});
  return page(200,'Your vocabulary pack is ready!','<p>Thank you for purchasing <strong>Morpheme Mastery – Grades 3–8</strong>. Your payment has been verified.</p><p>Download the ZIP, extract it, and open the interactive HTML in your browser. The printable PDF and answer key are included.</p>','<p><a class="button" href="'+DOWNLOAD_PATH+'?download=1">Download your ZIP</a></p><p>Save your file and receipt. Need assistance? <a href="mailto:chalkandroots@gmail.com">Contact Chalk &amp; Roots</a>.</p>');
}
