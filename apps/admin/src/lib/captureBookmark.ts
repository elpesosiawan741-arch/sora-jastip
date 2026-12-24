/**
 * "Kirim ke Sora" bookmark. Marketplaces (Amazon, Rakuten, ...) block our server, but not the admin's own browser.
 * The admin opens a product page, clicks the bookmark, and it reads the page's title, meta tags, JSON-LD, photos and
 * visible text, then opens the admin import page with that data in the URL fragment (never sent to any server
 * except our API, by the admin's logged-in session).
 *
 * Weight and size: rows of the page's details/spec tables that mention size or weight (Amazon "Product Details",
 * 登録情報, Rakuten spec tables) are sent as `specText`, also per Amazon variant, so the API reads them before AI guesses.
 *
 * Photos: Amazon's own gallery only (not review photos); elsewhere large, roughly square images near the top of the
 * page, and on Rakuten only the shop's own images (not Rakuten card banners).
 *
 * Yodobashi: price (税込) and stock are read from the text right after the product name, photos by the product number in
 * their file name. Its "バリエーション" are separate products with their own page, so each one is imported on its own.
 *
 * Variants (Amazon): the page's colour/size list is read from Amazon's own script data, then each variant's page is
 * opened in the background from the admin's browser (same site, max 30, three at a time) for its photos, price and stock.
 * The import tab is opened right away (a pop-up opened later would be blocked) and filled in when done.
 *
 * Plain ES5 on purpose: it runs inside other sites' pages, untouched by our build.
 */
const SOURCE = String.raw`(function(){
var A='__ADMIN__';
function q(s){return document.querySelector(s)}
function t(e){return e?String(e.innerText||e.textContent||'').trim():''}
var h=location.hostname,parts=[],ti=q('title');
if(ti)parts.push(ti.outerHTML);
[].forEach.call(document.querySelectorAll('meta[property],meta[name],meta[itemprop]'),function(m){parts.push(m.outerHTML)});
[].forEach.call(document.querySelectorAll('script[type="application/ld+json"]'),function(s){parts.push(s.outerHTML)});
var html=parts.join('\n').slice(0,60000),name='',price=null,imgs=[],text='',stock=null,rows='',amz=/(^|\.)amazon\.co\.jp$/.test(h);
function bal(s,i){var d=0,qt='',e=0;for(var j=i;j<s.length;j++){var c=s.charAt(j);if(qt){if(e)e=0;else if(c=='\\')e=1;else if(c==qt)qt='';continue}if(c=='"'||c=="'"){qt=c;continue}if(c=='{'||c=='[')d++;else if(c=='}'||c==']'){d--;if(!d)return s.slice(i,j+1)}}return null}
function jv(s,k){var m=new RegExp('["\']'+k+'["\']\\s*:\\s*([\\[{])').exec(s);if(!m)return null;var b=bal(s,m.index+m[0].length-1);if(!b)return null;try{return JSON.parse(b)}catch(e){try{return JSON.parse(b.replace(/'/g,'"'))}catch(e2){return null}}}
function tc(e){return e?String(e.textContent||'').replace(/\s+/g,' ').trim():''}
function spec(d,max){var out=[],seen={},re=/dimension|weight|size|サイズ|寸法|重量|重さ|質量|梱包|幅|奥行|高さ|厚さ|厚み/i;[].forEach.call(d.querySelectorAll('tr,li,dt'),function(e){var x;if(e.tagName=='TR')x=[].map.call(e.children,tc).join(' : ');else if(e.tagName=='DT')x=tc(e)+' : '+tc(e.nextElementSibling);else x=tc(e);if(x.length<300&&re.test(x)&&/\d/.test(x)&&!seen[x]){seen[x]=1;out.push(x)}});return out.join('\n').slice(0,max)}
function amzList(){var src='';[].forEach.call(document.scripts,function(s){var x=s.textContent||'';if(!src&&(x.indexOf('dimensionValuesDisplayData')>=0||x.indexOf('dimensionToAsinMap')>=0))src=x});if(!src)return null;
var dv=jv(src,'dimensionValuesDisplayData'),nm=jv(src,'dimensionsDisplay');
if(!dv){var mp=jv(src,'dimensionToAsinMap'),vv=jv(src,'variationValues'),dm=jv(src,'dimensions');if(mp&&vv&&dm){dv={};for(var k in mp){dv[mp[k]]=k.split('_').map(function(n,i){return(vv[dm[i]]||[])[+n]||''})}}}
if(!dv)return null;var as=Object.keys(dv).filter(function(a){return /^[A-Z0-9]{10}$/.test(a)&&dv[a]&&dv[a].length});if(as.length<2)return null;
var n=dv[as[0]].length;if(!nm||nm.length!=n){nm=[];for(var i=0;i<n;i++)nm.push('Pilihan '+(i+1))}
return{names:nm,asins:as,dv:dv}}
function amzPage(a){return fetch('/dp/'+a+'?th=1&psc=1',{credentials:'include'}).then(function(r){return r.text()}).then(function(x){
var d=new DOMParser().parseFromString(x,'text/html');if(!d.querySelector('#productTitle'))throw new Error('blocked');
var pr=null,im=[],av=null,pe=d.querySelector('#corePrice_feature_div .a-offscreen')||d.querySelector('#corePriceDisplay_desktop_feature_div .a-offscreen')||d.querySelector('.priceToPay .a-offscreen')||d.querySelector('#apex_desktop .a-offscreen')||d.querySelector('#twister-plus-price-data-price');
if(pe){var pn=parseInt(String(pe.value||pe.textContent||'').replace(/[^0-9.]/g,''),10);if(pn>0)pr=pn}
var ci=/["']colorImages["']\s*:\s*\{\s*["']initial["']\s*:\s*\[/.exec(x);if(ci){var b=bal(x,ci.index+ci[0].length-1);try{JSON.parse(b).forEach(function(g){var u=g.hiRes||g.large;if(u)im.push(u)})}catch(e){}}
if(!im.length){var li=d.querySelector('#landingImage');if(li&&li.getAttribute('data-old-hires'))im.push(li.getAttribute('data-old-hires'))}
var at=t(d.querySelector('#availability'))+t(d.querySelector('#outOfStock'));if(/在庫切れ|取り扱いできません|unavailable|out of stock/i.test(at))av=false;else if(pr)av=true;
return{key:a,priceJpy:pr,imageUrls:im.filter(function(u){return /^https:/.test(u)}).slice(0,6),available:av,specText:spec(d,1500)}})}
if(amz){
name=t(q('#productTitle'));
var p=q('#corePrice_feature_div .a-offscreen')||q('#corePriceDisplay_desktop_feature_div .a-offscreen')||q('#apex_desktop .a-offscreen')||q('.a-price .a-offscreen');
if(p){var n=parseInt(t(p).replace(/[^0-9]/g,''),10);if(n>0)price=n}
var li=q('#landingImage')||q('#imgBlkFront');
if(li){var o=li.getAttribute('data-old-hires');if(o)imgs.push(o);var d=li.getAttribute('data-a-dynamic-image');if(d&&!o){try{imgs=imgs.concat(Object.keys(JSON.parse(d)))}catch(e){}}}
[].forEach.call(document.querySelectorAll('#altImages img'),function(i){var s=i.src||'';if(/media-amazon|images-amazon/.test(s)&&!/play-icon|play-button|sprite|transparent|gif$/.test(s))imgs.push(s.replace(/\._[^.\/]+_\./,'.'))});
text=['#feature-bullets','#productOverview_feature_div','#detailBullets_feature_div','#productDetails_techSpec_section_1','#productDetails_detailBullets_sections1','#productDescription'].map(function(s){return t(q(s))}).filter(Boolean).join('\n')
}
if(!name)name=t(q('h1'));
if(/(^|\.)yodobashi\.com$/.test(h)){
var body=t(document.body),at=name?body.indexOf(name):-1;if(at>=0)body=body.slice(at+name.length);
body=body.replace(/\n\s*(重量|質量|幅|奥行き?|高さ|厚さ|外形寸法|本体サイズ)[ \t]*\n+[ \t]*(?=[約\d])/g,'\n$1 : ');
var buy=body.split(/この商品を(?:見|買|チェック)|おすすめ商品|関連商品/)[0].slice(0,3000).replace(/(?:希望小売|参考)価格[^\n]*/g,''),ym=/[￥¥]\s*([\d,]+)\s*[（(]税込/.exec(buy);
if(ym)price=parseInt(ym[1].replace(/,/g,''),10)||null;
var st=/(販売を?終了|販売休止|在庫なし|在庫切れ|品切れ)|カートに入れる|在庫あり|在庫残少/.exec(buy);if(st)stock=!st[1];
var pid=(/\/product\/(\d+)/.exec(location.pathname)||[])[1],shots={};
if(pid)(document.documentElement.innerHTML.replace(/\\\//g,'/').match(new RegExp('//image\\.yodobashi\\.com/product/[\\d/]+/'+pid+'_\\d+[\\w-]*\\.jpg','g'))||[]).forEach(function(u){var no=+u.split(pid+'_')[1].match(/^\d+/)[0],g=Math.floor((no-1)/5);if(!shots[g]||no<shots[g].no)shots[g]={no:no,u:'https:'+u}});
imgs=Object.keys(shots).sort(function(a,b){return a-b}).map(function(g){return shots[g].u});
text=body;rows=(body.match(/^(?:重量|質量|幅|奥行き?|高さ|厚さ|外形寸法|本体サイズ) : .*$/gm)||[]).join('\n').slice(0,500)
}
var shop=/(^|\.)rakuten\.co\.jp$/.test(h)?location.pathname.split('/')[1]:'';
var big=imgs.length?[]:[].slice.call(document.images).filter(function(i){var s=i.currentSrc||i.src||'',r=i.getBoundingClientRect(),w=i.naturalWidth,ht=i.naturalHeight;if(!/^https:/.test(s)||w<300||ht<300||r.height<=0)return false;var a=w/ht;if(a<0.7||a>1.45)return false;if(r.top+window.scrollY>2200)return false;if(shop&&s.indexOf('/'+shop+'/')<0)return false;return true}).slice(0,8).map(function(i){return i.currentSrc||i.src});
var seen={};imgs=imgs.concat(big).filter(function(u){if(!/^https:/.test(u)||u.length>2000||seen[u])return false;seen[u]=1;return true}).slice(0,12);
if(!text)text=t(q('main')||document.body);
text=text.replace(/\n{3,}/g,'\n\n').slice(0,6000);
var data={url:location.href,html:html,name:name.slice(0,400),priceJpy:price,imageUrls:imgs,available:stock,pageText:text,specText:(spec(document,3400)+(rows?'\n'+rows:'')).trim()};
function go(w){var u=A+'/products/import#'+encodeURIComponent(JSON.stringify(data));if(w)w.location.href=u;else if(!window.open(u,'_blank'))alert('Izinkan pop-up untuk '+h+', lalu klik tombol Kirim ke Sora lagi.')}
var L=amz?amzList():null;
if(!L){go(null);return}
var w=window.open('about:blank','_blank');if(!w){alert('Izinkan pop-up untuk '+h+', lalu klik tombol Kirim ke Sora lagi.');return}
try{w.document.write('<p style="font:16px sans-serif;padding:24px">Sora: membaca varian produk…</p>')}catch(e){}
var box=document.createElement('div');box.style.cssText='position:fixed;top:12px;right:12px;z-index:2147483647;background:#1f1f1f;color:#fff;font:14px sans-serif;padding:10px 14px;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.3)';document.body.appendChild(box);
var list=L.asins.slice(0,30),out=[],done=0,fails=0,next=0;
function show(){box.textContent='Sora: membaca varian '+done+'/'+list.length+'…'}show();
function finish(){box.parentNode&&box.parentNode.removeChild(box);
data.variants={optionNames:L.names.map(function(x){return String(x).slice(0,60)}),total:L.asins.length,items:list.map(function(a,i){var r=out[i]||{key:a,priceJpy:null,imageUrls:[],available:null,specText:''};r.options=L.dv[a].map(function(x){return String(x).slice(0,120)});return r})};go(w)}
function work(){if(next>=list.length)return Promise.resolve();var i=next++;return amzPage(list[i]).then(function(r){out[i]=r},function(){fails++}).then(function(){done++;show();if(fails>=4)next=list.length;return work()})}
Promise.all([work(),work(),work()]).then(finish,finish);
})();`;

/** javascript: URL for the bookmark, pointing at this admin site. */
export function captureBookmarkHref(adminOrigin: string): string {
  return 'javascript:' + encodeURIComponent(SOURCE.replace('__ADMIN__', adminOrigin.replace(/'/g, '')));
}

const STASH = 'sora.productCapture';

/** Keeps a captured page across a login redirect: call once at startup. */
export function stashCaptureFromUrl() {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === '/products/import' && window.location.hash.length > 1) {
    try {
      sessionStorage.setItem(STASH, window.location.hash.slice(1));
    } catch {
      /* storage full or blocked: the page reads the hash directly */
    }
  }
}

export function readCapture(): Record<string, unknown> | null {
  const raw = (window.location.hash.length > 1 ? window.location.hash.slice(1) : null) ?? sessionStorage.getItem(STASH);
  if (!raw) return null;
  try {
    const v = JSON.parse(decodeURIComponent(raw));
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function clearCapture() {
  sessionStorage.removeItem(STASH);
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
}

/** Where to go after login: back to the import page when a captured page is waiting. */
export function afterLoginPath(): string {
  try {
    return sessionStorage.getItem(STASH) ? '/products/import' : '/';
  } catch {
    return '/';
  }
}
