/** Flat illustrations of the landing journey. `data-at` marks when a part appears (0–1 of its scene), `data-to` when it leaves. */

export function ShopScene() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <circle cx="640" cy="500" r="185" fill="#c8402e"/>
      <path d="M-40 770C150 700 270 560 345 500q22-16 44 0c80 64 190 200 390 270z" fill="#d9cdb8"/>
      <path d="M302 536q30-26 43-36 22-16 44 0l46 40-26 20-24-20-20 26-24-24-18 18z" fill="#fff"/>
      <rect x="110" y="762" width="780" height="70" rx="14" fill="#cbb48e"/>
      <rect x="110" y="762" width="780" height="22" rx="11" fill="#e2cfab"/>
      <rect x="300" y="560" width="330" height="204" fill="#7b4b30"/>
      <path d="M560 560h70v204h-70z" fill="#653b25"/>
      <path d="M262 566q26-8 44-62h318q18 54 44 62z" fill="#2b3140"/>
      <path d="M262 566q26-8 44-62h40q-14 54-40 62z" fill="#424a5e"/>
      <path d="M296 512h338v-14H296z" fill="#171b26"/>
      <path d="M352 566v-60M402 566v-60M452 566v-60M502 566v-60M552 566v-60" stroke="#171b26" strokeWidth="5"/>
      <rect x="318" y="592" width="150" height="172" fill="#ffd98a"/>
      <path d="M318 648h150M318 704h150" stroke="#7b4b30" strokeWidth="8"/>
      <g>
        <rect x="330" y="616" width="20" height="28" rx="4" fill="#c8402e"/>
        <rect x="356" y="608" width="16" height="36" rx="7" fill="#22304d"/>
        <circle cx="394" cy="631" r="13" fill="#fff"/>
        <rect x="418" y="612" width="34" height="32" rx="3" fill="#5a8a7a"/>
        <rect x="330" y="670" width="38" height="30" rx="3" fill="#fff"/>
        <path d="M380 700l12-34 12 34z" fill="#22304d"/>
        <rect x="414" y="664" width="16" height="36" rx="6" fill="#c8402e"/>
        <rect x="436" y="672" width="20" height="28" rx="4" fill="#e8a13a"/>
        <rect x="332" y="722" width="52" height="38" fill="#c79a62"/>
        <rect x="394" y="728" width="60" height="32" fill="#b3854e"/></g>
      <rect x="490" y="600" width="118" height="164" fill="#3b2418"/>
      <path d="M486 592h126v78h-28v-8h-7v8h-28v-8h-7v8h-28v-8h-28z" fill="#22304d"/>
      <path d="M518 596v72M549 596v72M580 596v72" stroke="#17223a" strokeWidth="3"/>
      <circle cx="549" cy="630" r="20" fill="#fff"/>
      <text className="font-serif" fontWeight="700" x="549" y="640" fontSize="27" textAnchor="middle" fill="#22304d">店</text>
      <path d="M654 566v26" stroke="#171b26" strokeWidth="4"/>
      <rect x="632" y="590" width="44" height="62" rx="20" fill="#e2563f"/>
      <path d="M633 608h42M632 621h44M633 634h42" stroke="#a52f20" strokeWidth="2.5"/>
      <path d="M643 588h22v6h-22zM643 648h22v6h-22z" fill="#171b26"/>
      <rect x="702" y="604" width="92" height="160" rx="7" fill="#fff"/>
      <path d="M776 604h11a7 7 0 0 1 7 7v146a7 7 0 0 1-7 7h-11z" fill="#d5dbe4"/>
      <rect x="712" y="616" width="56" height="86" fill="#22304d"/>
      <g fill="#ffd98a">
        <rect x="718" y="622" width="10" height="21" rx="3"/>
        <rect x="749" y="622" width="10" height="21" rx="3" fill="#c8402e"/>
        <rect x="733" y="622" width="10" height="21" rx="3" fill="#8fc7d8"/>
        <rect x="718" y="650" width="10" height="21" rx="3" fill="#8fc7d8"/>
        <rect x="733" y="650" width="10" height="21" rx="3" fill="#c8402e"/>
        <rect x="749" y="650" width="10" height="21" rx="3"/>
        <rect x="718" y="678" width="10" height="21" rx="3" fill="#fff"/>
        <rect x="733" y="678" width="10" height="21" rx="3"/>
        <rect x="749" y="678" width="10" height="21" rx="3" fill="#8fc7d8"/></g>
      <rect x="714" y="724" width="50" height="16" rx="4" fill="#171b26"/>
      <path d="M224 764c-6-60 4-120 10-150" stroke="#5b3a26" strokeWidth="9" fill="none"/>
      <g fill="#eba9a4">
        <circle cx="205" cy="610" r="36"/>
        <circle cx="246" cy="586" r="42"/>
        <circle cx="270" cy="628" r="28"/></g>
      <g fill="#f6cdc8">
        <circle cx="198" cy="596" r="22"/>
        <circle cx="238" cy="570" r="25"/></g>
      </svg>
  );
}

export function QuoteScene() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <g transform="rotate(-3 500 600)">
        <path d="M346 448h330v336H346z" fill="#8f2718"/>
        <path d="M330 432h340v336l-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11-17-11-17 11z" fill="#fffaf0"/>
        <text className="font-serif" fontWeight="700" x="356" y="480" fontSize="26" fill="#171b26">Penawaran</text>
        <text x="644" y="478" fontSize="15" textAnchor="end" fill="#535b6d">angka contoh</text>
        <path d="M356 498h288" stroke="#171b26" strokeWidth="2"/>
        <g fontSize="19" fill="#171b26">
          <g data-at=".08">
            <text x="356" y="534">Tumbler ¥4.200</text>
            <text x="644" y="534" textAnchor="end" fontWeight="700">Rp470.400</text></g>
          <g data-at=".22">
            <text x="356" y="572">Biaya jasa</text>
            <text x="644" y="572" textAnchor="end" fontWeight="700">Rp94.080</text></g>
          <g data-at=".36">
            <text x="356" y="610">Kargo Hemat 0,5 kg</text>
            <text x="644" y="610" textAnchor="end" fontWeight="700">Rp147.500</text></g></g>
        <path d="M356 632h288" stroke="#171b26" strokeWidth="2" strokeDasharray="5 6"/>
        <g data-at=".5">
          <text x="356" y="664" fontSize="19" fill="#171b26">Total</text>
          <text className="font-serif" fontWeight="700" x="644" y="670" fontSize="34" textAnchor="end" fill="#171b26">Rp711.980</text></g></g>
      <g className="jr-stamp" data-at=".66" fill="none" stroke="#c8402e">
        <circle cx="406" cy="734" r="50" strokeWidth="7" fill="#fffaf0"/>
        <circle cx="406" cy="734" r="40" strokeWidth="2"/>
        <text className="font-serif" fontWeight="700" x="406" y="742" fontSize="23" textAnchor="middle" fill="#c8402e" stroke="none">Setuju</text></g></svg>
  );
}

export function WarehouseScene() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <path d="M190 440h620v330H190z" fill="#1a2640"/>
      <g fill="#34466b">
        <path d="M190 540h620v12H190zM190 650h620v12H190z"/>
        <path d="M190 440h12v330h-12zM798 440h12v330h-12z"/></g>
      <g>
        <path d="M222 478h72v62h-72z" fill="#c79a62"/>
        <path d="M276 478h18v62h-18z" fill="#a87a45"/>
        <path d="M306 500h50v40h-50z" fill="#e2cfab"/>
        <path d="M640 470h84v70h-84z" fill="#c79a62"/>
        <path d="M700 470h24v70h-24z" fill="#a87a45"/>
        <path d="M736 502h48v38h-48z" fill="#c8402e"/>
        <path d="M222 594h58v56h-58z" fill="#e2cfab"/>
        <path d="M290 610h60v40h-60z" fill="#c79a62"/>
        <path d="M716 586h70v64h-70z" fill="#e2cfab"/></g>
      <path d="M500 440v-60" stroke="#0f1830" strokeWidth="5"/>
      <path d="M452 470q10-34 48-34t48 34z" fill="#ffd98a"/>
      <path d="M452 470h96l110 292H342z" fill="#ffd98a" opacity=".13"/>
      <rect x="110" y="762" width="780" height="70" rx="14" fill="#8a5a38"/>
      <rect x="110" y="762" width="780" height="22" rx="11" fill="#b27a4d"/>
      <path d="M418 762l16-150h132l16 150z" fill="#fff"/>
      <path d="M540 612h26l16 150h-26z" fill="#cfd6e2"/>
      <rect x="396" y="590" width="208" height="22" rx="8" fill="#c8402e"/>
      <circle cx="500" cy="682" r="56" fill="#fffaf0" stroke="#171b26" strokeWidth="5"/>
      <g stroke="#171b26" strokeWidth="4">
        <path d="M456 682h8M469 651l6 6M500 638v9M531 651l-6 6M544 682h-8"/></g>
      <path className="jr-needle" d="M500 674v-34" stroke="#c8402e" strokeWidth="6" strokeLinecap="round"/>
      <circle cx="500" cy="672" r="7" fill="#171b26"/>
      <text className="jr-kg" x="500" y="716" fontSize="20" fontWeight="700" textAnchor="middle" fill="#171b26">0,4 kg</text>
      <path d="M436 590v-74h128v74z" fill="#c79a62"/>
      <path d="M536 516h28v74h-28z" fill="#a87a45"/>
      <path d="M494 516h14v74h-14z" fill="#c8402e"/>
      <path d="M501 516c-34-34-44-4 0 0 44-4 34-34 0 0" fill="none" stroke="#c8402e" strokeWidth="7"/>
      <path d="M700 762l24-110 24 110M724 762V650" stroke="#0f1830" strokeWidth="8" fill="none"/>
      <rect x="676" y="602" width="96" height="58" rx="9" fill="#e9edf3"/>
      <path d="M704 590h38v14h-38z" fill="#c2c8d3"/>
      <circle cx="706" cy="631" r="22" fill="#171b26"/>
      <circle cx="706" cy="631" r="12" fill="#5d86a8"/>
      <circle cx="701" cy="626" r="4" fill="#fff"/>
      <g data-at=".42" data-to=".56" stroke="#ffd98a" strokeWidth="7" strokeLinecap="round">
        <path d="M664 612l-24-14M658 634h-28M664 656l-24 14"/></g>
      <path d="M238 622h132v140H238z" fill="#fffaf0"/>
      <path d="M282 612h44v20h-44z" fill="#c8402e"/>
      <g fontSize="17" fontWeight="600" fill="#171b26">
        <g data-at=".16">
          <path d="M252 660l6 7 11-14" stroke="#c8402e" strokeWidth="5" fill="none"/>
          <text x="278" y="668">Kondisi</text></g>
        <g data-at=".46">
          <path d="M252 694l6 7 11-14" stroke="#c8402e" strokeWidth="5" fill="none"/>
          <text x="278" y="702">Foto</text></g>
        <g data-at=".7">
          <path d="M252 728l6 7 11-14" stroke="#c8402e" strokeWidth="5" fill="none"/>
          <text x="278" y="736">Berat</text></g></g>
      </svg>
  );
}

export function FlightScene() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <defs>
        <pattern id="jr-sea" width="80" height="40" patternUnits="userSpaceOnUse">
          <g fill="#2f7896" stroke="#d6edf3" strokeWidth="4">
            <g>
              <circle cx="40" cy="40" r="38"/>
              <circle cx="40" cy="40" r="25"/>
              <circle cx="40" cy="40" r="12"/></g>
            <circle cx="0" cy="60" r="38"/>
            <circle cx="0" cy="60" r="25"/>
            <circle cx="80" cy="60" r="38"/>
            <circle cx="80" cy="60" r="25"/></g></pattern></defs>
      <g fill="#fff">
        <path d="M60 560h230a30 30 0 0 0 0-60h-14a56 56 0 0 0-106-20 44 44 0 0 0-70 20H60a30 30 0 0 0 0 60z"/>
        <path d="M700 690h190a25 25 0 0 0 0-50h-14a46 46 0 0 0-86-16 36 36 0 0 0-56 16h-34a25 25 0 0 0 0 50z"/>
        <path d="M-420 660h160a24 24 0 0 0 0-48h-10a42 42 0 0 0-80-12 34 34 0 0 0-50 12h-20a24 24 0 0 0 0 48zM740 470h170a24 24 0 0 0 0-48h-10a42 42 0 0 0-80-12 34 34 0 0 0-50 12h-30a24 24 0 0 0 0 48z"/></g>
      <path d="M240 800q40-66 86-70 30-2 44 24 20-14 44 6 22 18 34 40z" fill="#5a8a7a"/>
      <path d="M326 730q30-2 44 24 20-14 44 6 22 18 34 40H350q10-40-24-70z" fill="#47705f"/>
      <path d="M560 772h170l-22 40H584z" fill="#171b26"/>
      <path d="M560 772h170l-6 12H566z" fill="#c8402e"/>
      <path d="M590 744h34v28h-34z" fill="#e8a13a"/>
      <path d="M626 744h34v28h-34z" fill="#fff"/>
      <path d="M608 716h34v28h-34z" fill="#c8402e"/>
      <path d="M680 726h28v46h-28z" fill="#fff"/>
      <path d="M684 734h20v9h-20z" fill="#22304d"/>
      <path d="M-760 1040C-700 900-640 800-520 800H1240C1360 800 1420 900 1480 1040z" fill="url(#jr-sea)"/></svg>
  );
}

export function HomeScene() {
  return (
    <svg viewBox="0 0 1000 1000" aria-hidden="true">
      <circle cx="350" cy="560" r="130" fill="#fbe0a1"/>
      <path d="M-60 770q170-150 330-92 130-110 300-30 160-70 480 122z" fill="#e0a043"/>
      <rect x="110" y="762" width="780" height="70" rx="14" fill="#8a6b3a"/>
      <rect x="110" y="762" width="780" height="24" rx="12" fill="#6f9152"/>
      <path d="M742 764c-2-90 14-170 34-226" stroke="#7b5230" strokeWidth="17" fill="none"/>
      <g fill="#3f7048">
        <path d="M776 540q-70-60-136-8 70-14 136 8z"/>
        <path d="M776 540q-90-10-118 62 50-52 118-62z"/>
        <path d="M776 540q70-70 140-14-76-14-140 14z"/>
        <path d="M776 540q90-4 110 68-46-58-110-68z"/></g>
      <g fill="#5b9160">
        <path d="M776 540q-34-80-104-70 66 14 104 70z"/>
        <path d="M776 540q30-84 100-78-62 18-100 78z"/></g>
      <circle cx="768" cy="552" r="10" fill="#7b5230"/>
      <circle cx="786" cy="554" r="10" fill="#7b5230"/>
      <path d="M330 610h330v154H330z" fill="#fffaf0"/>
      <path d="M590 610h70v154h-70z" fill="#e6dac2"/>
      <path d="M292 622l84-124h236l84 124z" fill="#b5432c"/>
      <path d="M292 622l84-124h40l-60 124z" fill="#d05a3f"/>
      <path d="M318 586h353M343 548h302" stroke="#8c301e" strokeWidth="5"/>
      <path d="M370 492h248v14H370z" fill="#8c301e"/>
      <path d="M462 650h74v114h-74z" fill="#ffd98a"/>
      <g className="jr-door">
        <path d="M462 650h74v114h-74z" fill="#22304d"/>
        <path d="M472 662h54v40h-54zM472 710h54v44h-54z" fill="#34466b"/></g>
      <path d="M456 644h86v7h-86z" fill="#7b4b30"/>
      <path d="M446 762h106v8H446z" fill="#c8402e"/>
      <rect x="358" y="660" width="76" height="60" fill="#8fc7d8"/>
      <path d="M358 660h76v60h-76zM396 660v60M358 690h76" stroke="#7b4b30" strokeWidth="6" fill="none"/>
      <rect x="562" y="660" width="70" height="60" fill="#8fc7d8"/>
      <path d="M562 660h70v60h-70zM597 660v60M562 690h70" stroke="#7b4b30" strokeWidth="6" fill="none"/>
      <g fill="#3f7048">
        <path d="M268 764q-40-90-70-94 46 0 70 60 0-90 26-128 16 60-6 118 24-46 54-46-42 26-56 90z"/></g>
      <path d="M246 764h52l-7-38h-38z" fill="#b5432c" transform="translate(0 2)"/>
      </svg>
  );
}

export function Parcel() {
  return (
    <svg className="jr-ride jr-box" width="120" height="120" viewBox="-60 -110 120 120" aria-hidden="true">
      <g className="jr-bag">
        <path d="M-34-84h68l6 84h-80z" fill="#fffaf0" stroke="#171b26" strokeWidth="3"/>
        <path d="M20-84h14l6 84H22z" fill="#d9cdb8"/>
        <path d="M-16-84c0-28 32-28 32 0" fill="none" stroke="#171b26" strokeWidth="4"/>
        <circle cx="-6" cy="-42" r="17" fill="#c8402e"/></g>
      <g className="jr-crate">
        <path d="M-44-72h88V0h-88z" fill="#c79a62" stroke="#171b26" strokeWidth="3"/>
        <path d="M22-70h20v68H22z" fill="#a87a45"/>
        <path d="M-6-72h11V0H-6zM-44-41h88v9h-88z" fill="#c8402e"/>
        <path d="M0-72c-34-32-44-2 0 0 44-2 34-32 0 0" fill="none" stroke="#c8402e" strokeWidth="7"/></g></svg>
  );
}

export function CargoPlane() {
  return (
    <svg className="jr-ride jr-plane" width="440" height="220" viewBox="-220 -110 440 220" aria-hidden="true">
      <path d="M-30-20l-70-74h40l92 74z" fill="#c2c8d3"/>
      <path d="M-196-6l-22-84h40l54 66z" fill="#c8402e"/>
      <path d="M-204 0q10-34 60-38h240q70 2 104 34 10 12-10 22-26 14-80 16H-110q-60-4-94-34z" fill="#fff"/>
      <path d="M-204 0q40 14 110 16h286q-26 16-82 18H-110q-60-4-94-34z" fill="#d5dbe4"/>
      <path d="M134-28q32 4 50 20h-40z" fill="#22304d"/>
      <path d="M-58-26h56v44h-56z" fill="#171b26"/>
      <path d="M-50-14h40v32h-40z" fill="#c79a62"/>
      <path d="M-34-14h8v32h-8z" fill="#c8402e"/>
      <circle cx="64" cy="-6" r="13" fill="#c8402e"/>
      <path d="M-10 14l-92 82h44L74 16z" fill="#e9edf3"/>
      <path d="M-10 14l-92 82h16L20 16z" fill="#fff"/>
      <rect x="-30" y="48" width="52" height="22" rx="10" fill="#22304d"/></svg>
  );
}
