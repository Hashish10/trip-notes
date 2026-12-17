#!/usr/bin/env node
// Link reader for the trip app.
// For every inbox/<id>.json ({"id","url"}) it opens the public yiwugo.com product or shop page,
// reads what the listing shows (shop, contact, booth address, product, price) and writes
// outbox/<id>.json (+ outbox/<id>.img for the product photo). It needs no token and sends nothing anywhere else.
'use strict';
const fs=require('fs'),path=require('path');

function ywgParse(h){
  h=String(h||'');const o={};
  const dec=s=>String(s||'').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'").replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(+n)).replace(/\s+/g,' ').trim();
  const abs=u=>!u?'':u.startsWith('//')?'https:'+u:u.replace(/^http:/,'https:');
  const tip=label=>{const m=new RegExp('<span class="tip-text">\\s*(?:'+label+')\\s*</span>([\\s\\S]{0,700})','i').exec(h);if(!m)return'';let f=m[1].replace(/^\s+/,'');
    if(/^<p[\s>]/i.test(f)){const p=/^<p[^>]*>([\s\S]*?)<\/p>/i.exec(f);f=p?p[1]:''}else{const e=f.search(/<\/span>|<\/li>|<\/p>/i);if(e>=0)f=f.slice(0,e)}
    return dec(f.replace(/<a[^>]*class="dtico"[\s\S]*?<\/a>/gi,' '))};
  // breadcrumb: market > floor > category > shop
  const cm=/<div class="cp_tit">[\s\S]*?<span class="left">([\s\S]*?)<\/span>/i.exec(h);
  if(cm)for(const m of cm[1].matchAll(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)){const u=m[1],t=dec(m[2]);
    if(/shopdetail\//.test(u)){o.shopUrl=abs(u);o.shopName=t}else if(/subIndustry=\d/.test(u))o.cat=t;else if(/floor=\d/.test(u))o.floor=t;else if(/subMarket=\d/.test(u))o.market=t}
  if(!o.shopUrl){const m=/href="((?:https?:)?\/\/[^"]*\/shopdetail\/\d+\/\d+[^"]*)"/i.exec(h);if(m)o.shopUrl=abs(m[1])}
  const sid=/shopdetail\/\d+\/(\d+)/.exec(o.shopUrl||'');if(sid)o.shopId=sid[1];
  const tt=dec((/<title>([\s\S]*?)<\/title>/i.exec(h)||[])[1]);
  // contact block
  o.contact=tip('Contacts?');o.mobile=tip('Mobile');o.tel=tip('Tel|Telephone|Phone');
  o.wechat=tip('WeChat')||dec((/icon-weixin\d*"[^>]*><\/i>\s*([^<\s][^<]*)</i.exec(h)||[])[1]);
  o.whatsapp=((/id="whatsappa"[^>]*num="([^"]+)"/i.exec(h)||[])[1]||tip('WhatsApp')).trim();
  for(const m of h.matchAll(/href="mailto:([^"?]+)\??([^"]*)"/gi)){if(/yiwugo\.com$/i.test(m[1]))continue;o.email=dec(m[1]);const n=/Shop No:\s*([^&]+)/i.exec(m[2]);if(n)o.shopNo=dec(n[1]);break}
  o.address=tip('Store Address')||tip('Address');o.factory=tip('Factory Address');
  o.main=dec((/class="mainProduct"[^>]*>([\s\S]*?)<\/p>/i.exec(h)||[])[1]);
  // product
  const h1=dec((/<h1[^>]*class="[^"]*\btit\b[^"]*"[^>]*>([\s\S]*?)<\/h1>/i.exec(h)||[])[1]);
  const pid=(/<input[^>]*name="productId"[^>]*>/i.exec(h)||[''])[0];const pv=/value="(\d+)"/.exec(pid);
  if(h1||pv){o.kind='product';if(pv)o.productId=pv[1];
    const cj=/[\u3400-\u9fff]/.exec(h1);o.title=(cj?h1.slice(0,cj.index):h1).trim()||tt;o.titleZh=cj?h1.slice(cj.index).trim():'';
    o.tiers=[];for(const m of h.matchAll(/<div class="price-one"\s+sellprice="(\d+)"\s+startnumber="(\d+)"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi)){const u=/\d\s+([^\d]+)$/.exec(dec(m[3]));o.tiers.push({p:+m[1]/100,n:+m[2]});if(u&&!o.unit)o.unit=u[1].trim()}
    const pb=(/<div class="pro-price-bord">([\s\S]*?)<\/li>/i.exec(h)||[])[1]||'';
    if(!o.tiers.length){const f=/<span class="f24">([\s\S]*?)<\/span>\s*<\/div>/i.exec(pb);if(f){const ns=dec(f[1]).replace(/\s*\.\s*/g,'.').match(/\d+(?:\.\d+)?/g)||[];if(ns.length){o.price=+ns[0];if(ns.length>1)o.priceMax=+ns[ns.length-1]}}
      const q=/cpqdl="(\d+)"[^>]*>\s*([^<]*)</i.exec(pb)||/cpqdl="(\d+)"[^>]*>\s*([^<]*)</i.exec(h);if(q){o.moq=+q[1];const u=/\d\s*(\D+)$/.exec(dec(q[2]));if(u)o.unit=u[1].trim()}}
    else{o.price=o.tiers[0].p;o.moq=o.tiers[0].n}
    if(o.price>=9999||o.moq>=9999){o.ask=1;delete o.price;delete o.priceMax;delete o.moq;o.tiers=[]}
    o.attrs=[];for(const m of h.matchAll(/<span class="sxa">([\s\S]*?)<\/span>\s*<span class="sxb">([\s\S]*?)<\/span>/gi)){const k=dec(m[1]).replace(/[:：]\s*$/,''),v=dec(m[2]);if(k&&v&&o.attrs.length<12)o.attrs.push([k,v])}
    const im=[];for(const m of h.matchAll(/(?:https?:)?\/\/ywgimg\.yiwugo\.com\/product\/[^"'?\s)]+\.(?:png|jpe?g|webp)/gi)){const u=m[0].startsWith('//')?'https:'+m[0]:m[0];if(!im.includes(u))im.push(u)}o.images=im.slice(0,8);
    const bg=/view_tem_bigimg[\s\S]{0,500}?<img[^>]*?(?:data-large|src)="([^"]+)"/i.exec(h);const b0=bg?bg[1].replace(/\?.*$/,''):'';o.image=/^(?:https?:)?\/\/[^\/]+\/.+\.(?:png|jpe?g|webp)$/i.test(b0)&&!/static\.yiwugo/.test(b0)?(b0.startsWith('//')?'https:'+b0:b0):(o.images[0]||'')}
  else{o.kind='shop';if(!o.shopName)o.shopName=tt.replace(/_?\s*Yiwugo\.com\s*$/i,'').trim()}
  for(const k of Object.keys(o))if(o[k]===''||o[k]==null)delete o[k];
  return o}

const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const okHost=h=>/(^|\.)yiwugo\.com$/i.test(String(h||''));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const shopPage=(a,b)=>'https://en.yiwugo.com/shopdetail/'+a+'/'+b+'_1.html';
// Which page a pasted link points to. Search/tracking parameters are dropped.
function target(raw){let u;try{u=new URL(String(raw||'').trim())}catch(e){return null}
  if(!/^https?:$/.test(u.protocol)||!okHost(u.hostname))return null;const s=u.pathname+u.search;let m;
  if((m=/product\/detail\/(\d+)/i.exec(s))||(m=/[?&](?:productId|pid)=(\d{5,})/i.exec(s)))return{kind:'product',url:'https://en.yiwugo.com/product/detail/'+m[1]+'.html'};
  if((m=/shopdetail\/(\d+)\/(\d+)/i.exec(s)))return{kind:'shop',url:shopPage(m[1],m[2])};
  if((m=/[?&]shopI[dD]=(\d{3,})/.exec(s)))return{kind:'shop',url:shopPage(1,m[1])};
  return{kind:'any',url:'https://'+u.hostname+u.pathname+u.search}}
async function get(url,bin){let last;
  for(let i=0;i<3;i++){const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),25000);
    try{const r=await fetch(url,{redirect:'follow',signal:ac.signal,headers:Object.assign({'User-Agent':UA,'Accept-Language':'en-US,en;q=0.9'},bin?{'Accept':'image/jpeg,image/png,image/*;q=0.8'}:{'Accept':'text/html,application/xhtml+xml'})});
      if(r.status>=500&&i<2){last=new Error('http '+r.status);clearTimeout(tm);await sleep(1500*(i+1));continue}
      const out={status:r.status,url:r.url,type:r.headers.get('content-type')||''};
      if(bin)out.buf=Buffer.from(await r.arrayBuffer());else out.text=await r.text();clearTimeout(tm);return out}
    catch(e){last=e;clearTimeout(tm);await sleep(1500*(i+1))}}
  throw last||new Error('fetch failed')}
const pick=(...v)=>{for(const x of v)if(x!=null&&x!=='')return x;return undefined};
async function readLink(raw,log){log=log||[];const tg=target(raw);if(!tg)return{ok:false,err:'not_yiwugo'};
  let pg;try{pg=await get(tg.url)}catch(e){return{ok:false,err:'fetch_failed',detail:String(e&&e.message||e).slice(0,200)}}
  if(!okHost(new URL(pg.url).hostname))return{ok:false,err:'not_yiwugo'};
  if(pg.status===404)return{ok:false,err:'not_found'};
  if(pg.status!==200)return{ok:false,err:'http_'+pg.status};
  const p=ywgParse(pg.text);let prod=null,sp=null;
  if(p.kind==='product'&&p.title){prod=p;
    if(p.shopId){const su=shopPage((/shopdetail\/(\d+)\//.exec(p.shopUrl||'')||[0,1])[1],p.shopId);await sleep(700);
      try{const s=await get(su);if(s.status===200)sp=ywgParse(s.text);else log.push('shop page http '+s.status)}catch(e){log.push('shop page: '+String(e&&e.message||e).slice(0,120))}}}
  else if(tg.kind!=='product'&&(p.mobile||p.address||p.contact||p.main)){sp=p;const m=/shopdetail\/(\d+)\/(\d+)/.exec(pg.url);if(m){sp.shopId=m[2];sp.ch=m[1]}}
  else return{ok:false,err:'unreadable',detail:'status 200, '+pg.text.length+' bytes, title: '+((/<title>([\s\S]*?)<\/title>/i.exec(pg.text)||[])[1]||'').trim().slice(0,80)};
  const a=sp||{},b=prod||{},sid=pick(a.shopId,b.shopId),ch=a.ch||(/shopdetail\/(\d+)\//.exec(pick(b.shopUrl,'')||'')||[0,1])[1];
  const out={ok:true,shop:{id:sid,url:sid?shopPage(ch,sid):undefined,name:pick(a.shopName,b.shopName),contact:pick(a.contact,b.contact),mobile:pick(a.mobile,b.mobile),tel:pick(a.tel,b.tel),
    wechat:pick(a.wechat,b.wechat),whatsapp:pick(a.whatsapp,b.whatsapp),email:pick(a.email,b.email),no:pick(a.shopNo,b.shopNo),address:a.address,factory:a.factory,main:a.main,market:b.market,floor:b.floor,cat:b.cat}};
  if(prod){out.product={id:prod.productId,url:tg.kind==='product'?tg.url:pg.url,title:prod.title,titleZh:prod.titleZh,price:prod.price,priceMax:prod.priceMax,moq:prod.moq,unit:prod.unit,tiers:prod.tiers&&prod.tiers.length>1?prod.tiers:undefined,ask:prod.ask,attrs:prod.attrs&&prod.attrs.length?prod.attrs:undefined};out.image=prod.image}
  return JSON.parse(JSON.stringify(out))}
// The product photo: a resized copy when the site's own image server can make one, otherwise the original.
async function readImage(u,log){if(!u)return null;const tries=[];
  if(/ywgimg\.yiwugo\.com/i.test(u)){const q='?x-oss-process=image/resize,m_lfit,h_1000,w_1000/format,jpg/quality,q_80';tries.push(u+q,u,u.replace(/^http:/,'https:')+q,u.replace(/^https:/,'http:'))}else tries.push(u);
  for(const x of [...new Set(tries)]){try{const r=await get(x,true);if(r.status===200&&/^image\//i.test(r.type)&&r.buf.length>500&&r.buf.length<6e6)return r.buf;log.push('image '+r.status+' '+r.type+' '+(r.buf?r.buf.length:0))}catch(e){log.push('image: '+String(e&&e.message||e).slice(0,100))}}
  return null}
async function main(inDir,outDir){const now=Date.now();fs.mkdirSync(outDir,{recursive:true});
  // old results are removed after a day and a half
  for(const f of fs.readdirSync(outDir)){if(!f.endsWith('.json'))continue;try{const j=JSON.parse(fs.readFileSync(path.join(outDir,f),'utf8'));if(now-(j.t||0)>36*3600e3){fs.unlinkSync(path.join(outDir,f));const im=path.join(outDir,f.replace(/\.json$/,'.img'));if(fs.existsSync(im))fs.unlinkSync(im)}}catch(e){}}
  if(!fs.existsSync(inDir))return 0;let n=0;
  for(const f of fs.readdirSync(inDir).sort()){const fp=path.join(inDir,f);if(!f.endsWith('.json')){continue}
    const id=f.slice(0,-5);let res;const log=[];
    if(!/^[\w-]{1,80}$/.test(id)||n>=25){if(n<25)fs.unlinkSync(fp);continue}
    try{const j=JSON.parse(fs.readFileSync(fp,'utf8'));res=await readLink(j.url,log);res.url=String(j.url||'').slice(0,600)}catch(e){res={ok:false,err:'failed',detail:String(e&&e.message||e).slice(0,200)}}
    if(res.ok&&res.image){const buf=await readImage(res.image,log);if(buf){fs.writeFileSync(path.join(outDir,id+'.img'),buf);res.img=1}}
    delete res.image;res.v=1;res.id=id;res.t=Date.now();if(log.length)res.log=log;
    fs.writeFileSync(path.join(outDir,id+'.json'),JSON.stringify(res));fs.unlinkSync(fp);n++;
    console.log(id,res.ok?'ok':'error: '+res.err,res.shop&&res.shop.name?'| '+res.shop.name:'');await sleep(900)}
  return n}
module.exports={ywgParse,target,readLink,readImage,main};
if(require.main===module)main(process.argv[2]||'inbox',process.argv[3]||'outbox').then(n=>console.log('links read:',n)).catch(e=>{console.error(e);process.exit(1)});
