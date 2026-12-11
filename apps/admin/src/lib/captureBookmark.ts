/**
 * "Kirim ke Sora" bookmark. Marketplaces (Amazon, Rakuten, ...) block our server, but not the admin's own browser.
 * The admin opens a product page, clicks the bookmark, and it reads the page's title, meta tags, JSON-LD, photos and
 * visible text, then opens the admin import page with that data in the URL fragment (never sent to any server
 * except our API, by the admin's logged-in session).
 *
 * Photos: Amazon's own gallery only (not review photos); elsewhere large, roughly square images near the top of the
 * page, and on Rakuten only the shop's own images (not Rakuten card banners).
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
var html=parts.join('\n').slice(0,60000),name='',price=null,imgs=[],text='';
if(/(^|\.)amazon\.co\.jp$/.test(h)){
name=t(q('#productTitle'));
var p=q('#corePrice_feature_div .a-offscreen')||q('#corePriceDisplay_desktop_feature_div .a-offscreen')||q('#apex_desktop .a-offscreen')||q('.a-price .a-offscreen');
if(p){var n=parseInt(t(p).replace(/[^0-9]/g,''),10);if(n>0)price=n}
var li=q('#landingImage')||q('#imgBlkFront');
if(li){var o=li.getAttribute('data-old-hires');if(o)imgs.push(o);var d=li.getAttribute('data-a-dynamic-image');if(d&&!o){try{imgs=imgs.concat(Object.keys(JSON.parse(d)))}catch(e){}}}
[].forEach.call(document.querySelectorAll('#altImages img'),function(i){var s=i.src||'';if(/media-amazon|images-amazon/.test(s)&&!/play-icon|play-button|sprite|transparent|gif$/.test(s))imgs.push(s.replace(/\._[^.\/]+_\./,'.'))});
text=['#feature-bullets','#productOverview_feature_div','#detailBullets_feature_div','#productDetails_techSpec_section_1','#productDetails_detailBullets_sections1','#productDescription'].map(function(s){return t(q(s))}).filter(Boolean).join('\n')
}
if(!name)name=t(q('h1'));
var shop=/(^|\.)rakuten\.co\.jp$/.test(h)?location.pathname.split('/')[1]:'';
var big=imgs.length?[]:[].slice.call(document.images).filter(function(i){var s=i.currentSrc||i.src||'',r=i.getBoundingClientRect(),w=i.naturalWidth,ht=i.naturalHeight;if(!/^https:/.test(s)||w<300||ht<300||r.height<=0)return false;var a=w/ht;if(a<0.7||a>1.45)return false;if(r.top+window.scrollY>2200)return false;if(shop&&s.indexOf('/'+shop+'/')<0)return false;return true}).slice(0,8).map(function(i){return i.currentSrc||i.src});
var seen={};imgs=imgs.concat(big).filter(function(u){if(!/^https:/.test(u)||u.length>2000||seen[u])return false;seen[u]=1;return true}).slice(0,12);
if(!text)text=t(q('main')||document.body);
text=text.replace(/\n{3,}/g,'\n\n').slice(0,6000);
var data={url:location.href,html:html,name:name.slice(0,400),priceJpy:price,imageUrls:imgs,pageText:text};
var w=window.open(A+'/products/import#'+encodeURIComponent(JSON.stringify(data)),'_blank');
if(!w)alert('Izinkan pop-up untuk '+h+', lalu klik tombol Kirim ke Sora lagi.');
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
