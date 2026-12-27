/* ───────────────────────────────────────────────────────────────────────────
   DIMENSIONS (metres). 12 ft storeys, 3½ ft railing with 8 ft clear above it,
   8 shelves of 1½ in books, a rest area every 300.6 yards. The section is
   exactly 2856/38 storeys long, which makes the whole building exactly square.
   ─────────────────────────────────────────────────────────────────────────── */
const FT = 0.3048, IN = 0.0254;
const H = 12 * FT, SLAB = 0.5 * FT, RAIL = 3.5 * FT;
const BOOKS = 57, SHELVES = 8, BAYS = 119, PER_BAY = BOOKS * SHELVES, PER_SIDE = PER_BAY * BAYS;
const BW = 1.5 * IN, UP = 1.5 * IN, BAY = BOOKS * BW + UP, PITCH = 11 * IN, BASE = 0.08;
const LS = 2856 / 38 * H, SH = BAYS * BAY, REST = LS - SH;
const EDGE = 50 * FT, WALK = 3.0, WALL = EDGE + WALK;
const requestedPages = Number(new URLSearchParams(location.search).get('pages'));
const pages = Number.isInteger(requestedPages) && requestedPages >= 1 && requestedPages <= 410 ? requestedPages : 410;
const bookChars = pages * 3200, halfLog = bookChars / 2 * lg(95);
const floorLog = halfLog - lg(38), sectionLog = halfLog - lg(2856);
const CELLS = 1800, ND = Math.floor(floorLog) + 1, LOOP = Math.ceil(ND / CELLS);       // wall digits per section; sections per full floor number
const KF = 330, KM = 11, VIEW = 1600;               // storeys drawn, storeys furnished, half-length drawn
const TEXW = 2048, TEXH = Math.ceil(ND / TEXW);

const spine = makeEngine(pages);
const U = {
  uSpine: { value: new Int32Array(4) },
  uTopEnd: { value: 0 },
  uFloorLow: { value: 0 }, uSecLow: { value: 0 }, uSecIndex: { value: 0 }, uTop: { value: ND - 1 },
  uLight: { value: 1 }, uI: { value: new THREE.Vector2(-9e9, 9e9) }, uX: { value: new THREE.Vector2(-9e9, 9e9) },
  uBlurX: { value: 0 }, uWarp: { value: 0 }, uSmear: { value: 0 }, uFlowX: { value: 0 }, uStreak: { value: 0 }, uTime: { value: 0 }, uHue: { value: 0 }, uFlow: { value: 0 },
  uHovA: { value: new THREE.Vector3(9999, 0, 0) }, uHovB: { value: new THREE.Vector3() },
  uDigits: { value: null }, uGlyph: { value: null }, uSigns: { value: null }, uNear: { value: 1 },
};
const f = x => { const s = x.toFixed(6); return s; };
const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp usampler2D;
#define H ${f(H)}
#define SLAB ${f(SLAB)}
#define LS ${f(LS)}
#define SH ${f(SH)}
#define REST ${f(REST)}
#define BAY ${f(BAY)}
#define BW ${f(BW)}
#define UPR ${f(UP)}
#define PITCH ${f(PITCH)}
#define BASE ${f(BASE)}
#define EDGE ${f(EDGE)}
#define WALK ${f(WALK)}
#define VIEW ${f(VIEW)}
uniform float uLight, uBlurX, uSmear, uWarp, uFlowX, uStreak, uTime, uHue, uFlow, uNear;
uniform vec2 uI, uX;
uniform int uTopEnd; // signed offset to the last occupied section on the top floor
uniform int uFloorLow, uSecLow, uSecIndex, uTop;
`;
const FRAG = COMMON + /* glsl */`
out vec4 outColor;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 rnd(uvec3 v){ return vec3(pcg(v))/4294967295.0; }
float n1(float x){ float i=floor(x),t=fract(x); t=t*t*(3.-2.*t); return mix(rnd(uvec3(int(i)+70000,3,7)).x,rnd(uvec3(int(i)+70001,3,7)).x,t); }
float n2(vec2 p){ vec2 i=floor(p),t=fract(p); t=t*t*(3.-2.*t); ivec2 k=ivec2(i)+70000;
  return mix(mix(rnd(uvec3(k,1)).x,rnd(uvec3(k+ivec2(1,0),1)).x,t.x),mix(rnd(uvec3(k+ivec2(0,1),1)).x,rnd(uvec3(k+ivec2(1,1),1)).x,t.x),t.y); }
// box-filtered periodic pulse: 1 where mod(x,p) < w, antialiased over a footprint fw
float pulse(float x,float p,float w,float fw){ fw=max(fw,1e-5); float a=(x-.5*fw)/p,b=(x+.5*fw)/p,k=w/p;
  return clamp(((floor(b)*k+min(fract(b),k))-(floor(a)*k+min(fract(a),k)))*p/fw,0.,1.); }
// line of lamps under each ceiling; d runs from the railing (0) to the shelves (WALK)
float lampLight(float y,float d,vec3 n){ vec2 L=vec2(H-SLAB-.06-y,1.45-d); float r2=dot(L,L)+.12; return max(dot(n.yz,L),0.)/sqrt(r2)/sqrt(r2)*1.25; }
vec3 lit(vec3 a,float y,float d,vec3 n){
  vec3 lamp=vec3(1.18,.98,.72)*lampLight(y,d,n)*uLight;
  vec3 amb=mix(vec3(.030,.042,.055),vec3(.17,.20,.195),uLight)*(.75+.25*n.y)*mix(1.,.72,smoothstep(0.,WALK,d));
  return a*(lamp+amb); }
vec3 hazeColor(vec3 dir){ vec3 day=mix(vec3(.085,.135,.14),vec3(.36,.38,.32),smoothstep(-1.,1.,dir.y)); return mix(vec3(.004,.007,.010),day,uLight); }
// travelling fast along the shelves: light drawn out into long horizontal streaks that rush past
vec3 rush(vec3 c,vec3 rel){
  vec3 w=rel+cameraPosition; float q=w.y+w.z*1.37, s=0., t=0.;
  for(int k=0;k<3;k++){ float fr=k==0?13.:k==1?4.1:1.1, len=k==0?7.:k==1?16.:45., rw=q*fr, u0=rel.x/len;
    float lod=(1.-smoothstep(.3,1.1,fwidth(rw)))*(1.-smoothstep(.3,1.2,fwidth(u0))); vec3 h=rnd(uvec3(int(floor(rw))+400000,k,11));
    float v=n1(u0+uFlowX*(.55+.9*h.x)*7./len+h.y*900.+2000.); s+=mix(.5,v,lod)*(.35+.65*h.z)/.675; t+=pow(v,6.)*step(.55,h.z)*lod; }
  s/=3.; vec3 warm=vec3(1.25,.98,.66), cold=vec3(.55,1.05,1.35), deep=vec3(1.55,.62,.55), tint=uHue<1.?mix(warm,cold,uHue):mix(cold,deep,min(uHue-1.,1.));
  float l=dot(c,vec3(.3,.55,.15)); vec3 m=mix(c,tint*l,.62)*(.30+1.45*s)+tint*t*(.05+.40*l)*mix(.2,1.,uLight); return mix(c,m,uWarp); }
vec3 finish(vec3 c,vec3 rel,float glow){ if(uWarp>.001) c=rush(c,rel); float D=length(rel); float a=1.-exp(-D/310.); a=mix(a,a*a,glow*.6);
  c=mix(c,hazeColor(rel/max(D,.001)),a); c=1.-exp(-c*1.55); return pow(c,vec3(1./2.2)); }
`;

const mat = (vs, fs, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: COMMON + vs, fragmentShader: FRAG + fs, side: THREE.DoubleSide, ...o });

/* ── long strips, one instance per storey per side: iF = (storey offset, side) ── */
function stripGeo(quads) {
  const p = [], n = [], k = [], ix = [];
  for (const [y0, d0, y1, d1, ny, nd, kind] of quads) {
    const cuts = [-1, -.2, -.05, -.012, .012, .05, .2, 1];      // one 3 km quad would interpolate depth too coarsely
    for (let c = 0; c < cuts.length - 1; c++) {
      const b = p.length / 3, a = cuts[c], e = cuts[c + 1];
      p.push(a, y0, d0, e, y0, d0, e, y1, d1, a, y1, d1);
      for (let i = 0; i < 4; i++) { n.push(0, ny, nd); k.push(kind); }
      ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(k, 1)); g.setIndex(ix);
  const inst = []; for (let i = 0; i <= KF; i++) for (const s of i ? [i, -i] : [0]) inst.push(s, 1, s, -1);
  g.setAttribute('iF', new THREE.InstancedBufferAttribute(new Float32Array(inst), 2)); g.instanceCount = inst.length / 2;
  return g;
}
const STRIP_VS = /* glsl */`
in vec2 iF; in float aKind; out vec3 vL, vN, vRel; flat out ivec2 vF; flat out int vK;
void main(){
  float x=clamp(cameraPosition.x+position.x*VIEW,uX.x,uX.y);
  vec3 w=vec3(x,position.y+iF.x*H,iF.y*(EDGE+position.z));
  vL=vec3(x,position.y,position.z); vN=normal; vRel=w-cameraPosition; vF=ivec2(iF); vK=int(aKind+.5);
  bool railAtBottom=(vK==4&&iF.x==uI.x);
  gl_Position=(iF.x<uI.x||iF.x>uI.y||railAtBottom)?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);
}`;

const structureMat = mat(STRIP_VS, /* glsl */`
in vec3 vL,vN,vRel; flat in ivec2 vF; flat in int vK;
void main(){
  float fx=fwidth(vL.x)+uBlurX, fd=fwidth(vL.z), glow=0.; vec3 n=normalize(vN), c;
  if(vK==0){                                   // walkway: dark boards, runner with a pale border
    float d=vL.z, run=smoothstep(.55,.55+fd+.004,d)*(1.-smoothstep(2.35,2.35+fd+.004,d));
    float bd=pulse(d-.62,1.62,.05,fd)*run;
    float seam=pulse(vL.x,2.4,.006,fx)*.5+pulse(d,.2,.005,fd);
    float g=n2(vec2(vL.x*2.,d*30.))*(1.-smoothstep(.02,.2,fx));
    c=mix(vec3(.15,.095,.06)*(.75+.5*g),vec3(.03,.02,.012),clamp(seam,0.,1.));
    float weave=.88+.24*n2(vL.xz*160.)*(1.-smoothstep(.002,.012,fd+fx));
    c=mix(c,vec3(.055,.135,.135)*weave,run); c=mix(c,vec3(.50,.40,.21),bd);
    float pool=pulse(vL.x+.3,BAY*2.,1.3,max(fx,1.6));
    c=lit(c,vL.y,d,n)*(.72+.75*pool*uLight);
    c*=mix(.45,1.,smoothstep(0.,.35,WALK-d));
  } else if(vK==1){                            // ceiling: plaster with lamp panels
    float d=vL.z; c=lit(vec3(.55,.56,.50),vL.y-.6,d,vec3(0,0,0))*1.15;
    float beam=pulse(vL.x,BAY*2.,.14,fx); c*=1.-.35*beam;
    float lx=pulse(vL.x-BAY-.45,BAY*2.,1.3,fx), ld=smoothstep(1.28,1.28+fd+.003,d)*(1.-smoothstep(1.60,1.60+fd+.003,d));
    c=mix(c,mix(vec3(.02),vec3(4.2,3.4,2.4),uLight),lx*ld); glow=lx*ld*uLight;
  } else if(vK==2){                            // slab edge facing the drop
    c=lit(vec3(.42,.43,.38),.4,-.4,vec3(0,.2,-1))+vec3(.10,.105,.09)*uLight;
    c*=1.-.6*pulse(vL.x,BAY*2.,.02,fx);
  } else {                                     // railing: patinated bronze
    c=lit(vec3(.13,.24,.22),max(vL.y,.2),vL.z+.2,n)+vec3(.10,.09,.05)*max(n.y,0.)*uLight;
  }
  outColor=vec4(finish(c,vRel,glow),1.);
}`);

const wallMat = mat(STRIP_VS, /* glsl */`
in vec3 vL,vN,vRel; flat in ivec2 vF; flat in int vK;
uniform usampler2D uDigits; uniform sampler2D uGlyph; uniform vec3 uHovA,uHovB;
uniform ivec4 uSpine;
// Rank modulo 95^12 as three base-95^4 digits, least significant first.
int spineChar(int df, int ds, int slot, int ci) {
  const int M = 81450625;
  int lo=uSpine.x+df*${spine.floorStep}+ds*${spine.slots}+slot+M;
  int mid=uSpine.y+lo/M-1+M;
  int hi=(uSpine.z+mid/M-1+M)%M;
  lo%=M; mid%=M;
  uint context=uint((hi/9025)*9025+mid%9025);
  uvec2 ab=uvec2((hi%9025)*9025+mid/9025,lo);
  for(int r=5; r>=0; --r) {
    bool odd = (r&1)!=0;
    uint x = (odd ? ab.x : ab.y) ^ (context*0x9e3779b9u) ^ uint(${pages*8}+r);
    x = (x^(x>>16u))*0x7feb352du;
    x = (x^(x>>15u))*0x846ca68bu;
    uint delta = (x^(x>>16u)) % uint(M);
    if(odd) ab.y = (ab.y + uint(M) - delta) % uint(M);
    else ab.x = (ab.x + uint(M) - delta) % uint(M);
  }
  const uint place[4] = uint[4](857375u,9025u,95u,1u);
  return 32 + int(((ci<4 ? ab.x : ab.y) / place[ci%4]) % 95u);
}
const vec3 WOOD=vec3(.115,.066,.040), PLASTER=vec3(.60,.61,.53), INK=vec3(.030,.052,.055);
vec3 hide(float r){ int i=int(r*9.);                      // binding cloth
  return i==0?vec3(.20,.045,.040):i==1?vec3(.035,.075,.14):i==2?vec3(.05,.115,.075):i==3?vec3(.27,.165,.075):i==4?vec3(.055,.048,.045):i==5?vec3(.33,.27,.17):i==6?vec3(.13,.05,.10):i==7?vec3(.10,.13,.13):vec3(.24,.10,.03); }
float glyph(int ch,vec2 q,vec2 gx,vec2 gy){ int k=ch-32; vec2 o=vec2(k&15,k>>4); return textureGrad(uGlyph,vec2((o.x+q.x)/16.,1.-(o.y+1.-q.y)/6.),gx,gy).r; }
int digitAt(int p){                                         // p counts from the ones place
  if(p<8){ int v=uFloorLow+vF.x; v=((v%100000000)+100000000)%100000000; for(int i=0;i<p;i++) v/=10; return v%10; }
  return int(texelFetch(uDigits,ivec2(p%${TEXW},p/${TEXW}),0).r); }
bool hasBook(int section, int slot) {
  return vF.x!=int(uI.y) || section<uTopEnd || (section==uTopEnd && slot<${spine.lastSlots});
}
// Keep the number strip above the clock rim (2.72 m) in both rendering paths.
const float NUMBER_BASE=2.93, RULE_BOTTOM=2.79, RULE_TOP=3.41;
// colour of the wall averaged over the distance covered while the shutter is open
vec3 smeared(float X,float y,float fx,float fy){
  float top=BASE+8.*PITCH, R0=X-SH; vec3 c;
  #define COV(a,b) pulse(R0-(a),LS,(b)-(a),fx)
  if(y<top+.14){
    float ys=mod(y-BASE,PITCH), v=(ys-IN1)/.2413, wd=(y<BASE||y>top)?1.:max(pulse(y-BASE,PITCH,IN1,fy),UPR/BAY), e=max(fy/.2413,.01);
    float far=smoothstep(.02,.08,fy), band=max(1.-smoothstep(.01,.01+e,abs(v-.085)),1.-smoothstep(.01,.01+e,abs(v-.915)));
    vec3 book=vec3(.128,.092,.070)*mix(mix(.42,1.,smoothstep(PITCH,PITCH-.10,ys))*(1.+.7*band)*(v>1.?.25:1.),.8,far);
    if(vF.x==int(uI.y) && int(floor(X/LS))>=uTopEnd){
      float x=mod(X,LS);
      int shelf=int(clamp(floor((y-BASE)/PITCH),0.,7.)), pos=int(clamp((mod(x,BAY)-UPR)/BW,0.,56.));
      int slot=(vF.y>0 ? ${PER_SIDE} : 0)+int(x/BAY)*456+shelf*57+pos;
      if(!hasBook(int(floor(X/LS)),slot)) book=WOOD*.30;
    }
    c=mix(book,WOOD*1.15,wd);
    vec3 pl=y<.12?WOOD:PLASTER*.96; float h=sqrt(max(.9025-(y-1.70)*(y-1.70),0.));
    c=mix(c,pl,COV(0.,REST));
    if(y<2.5) c+=(vec3(.50,.45,.36)-pl)*COV(.15,2.75); if(y<2.15) c+=(vec3(.42,.36,.27)-pl)*COV(6.3,7.5); if(y<2.05) c+=(vec3(.05,.115,.115)-pl)*COV(9.9,11.3);
    if(y>.75&&y<2.35) c+=(vec3(.85,.83,.72)-pl)*COV(7.85,9.35); if(h>0.) c+=(vec3(.90,.88,.78)-pl)*COV(4.3-h,4.3+h);
  } else { float v=(y-NUMBER_BASE)/(2.*LS/${CELLS}.); c=mix(PLASTER*.96,INK,.27*smoothstep(.08,.2,v)*smoothstep(.95,.8,v));
    c*=1.-.5*(1.-smoothstep(.004,.004+fy,abs(y-RULE_BOTTOM)))-.5*(1.-smoothstep(.004,.004+fy,abs(y-RULE_TOP))); }
  return c; }
void main(){
  float X=vL.x, y=vL.y, fx=fwidth(X)+uBlurX, fy=fwidth(y), side=float(vF.y);
  float sec=floor(X/LS), xs=X-sec*LS; vec3 V=vec3(vRel.x,vRel.y,vRel.z*side); vec3 c; float glow=0.;
  bool rest=xs>SH; float r=xs-SH, top=BASE+8.*PITCH; const vec3 N=vec3(0,0,-1); float bl=smoothstep(.13,.24,uBlurX);
  if(bl>=1.){ c=vec3(0.); } else if(y<top+.03 && !rest){
    float bay=floor(xs/BAY), xb=xs-bay*BAY, sh=clamp(floor((y-BASE)/PITCH),0.,7.), ys=y-BASE-sh*PITCH;
    float cU=pulse(xs,BAY,UPR,fx), cB=y<BASE?1.:pulse(y-BASE,PITCH,IN1,fy); if(y>top) cB=1.;
    float w=max(cU,cB);
    // look into the recess: 3.5 cm to the spines, flush if this book is the one pulled forward
    vec2 per=V.xy/max(V.z,.05); vec2 q=vec2(xb,ys)+per*.035;
    int pos=int(clamp(floor((q.x-UPR)/BW),0.,56.));
    bool hov=int(uHovA.x)==vF.x&&int(uHovA.y)==vF.y&&int(uHovA.z)==int(sec)&&int(uHovB.x)==int(bay)&&int(uHovB.y)==int(sh);
    int flushPos=int(floor((xb-UPR)/BW)); bool me=hov&&flushPos==int(uHovB.z)&&ys>IN1&&ys<IN1+.2413&&xb>UPR;
    if(me){ q=vec2(xb,ys); pos=flushPos; }
    uvec3 id=uvec3(uint(((uFloorLow+vF.x)+100000000)%100000000)*2u+uint(vF.y>0),uint(uSecLow+int(sec)+1000000),uint(int(bay)*456+int(sh)*57+pos));
    int slot=int(id.z)+(vF.y>0 ? ${PER_SIDE} : 0);
    float fu=(q.x-UPR)/BW-float(pos), v=(q.y-IN1)/.2413;
    vec3 book;
    if(hasBook(int(sec),slot)){
      vec3 R=rnd(id), R2=rnd(id+uvec3(0,0,900000));
      book=hide(R.x); book=mix(vec3(dot(book,vec3(.3,.55,.15))),book,.82)*(.62+.5*R.y);
      float det=1.-smoothstep(.10,.55,fx/BW);
      float nx=(fu-.5)*1.5; float shade=mix(.80,sqrt(max(1.-nx*nx,0.))*1.06*smoothstep(0.,.07,fu)*smoothstep(1.,.93,fu),det);
      float gilt=0.;
      if(det>0.){
        float e=max(fy/.2413,.004), b1=.06+.05*R2.x;
        #define BAND(c0) (1.-smoothstep(.006,.006+e,abs(v-(c0))))
        gilt=max(BAND(b1),BAND(1.-b1));
        // Eight characters at the original spacing, centered between the bands.
        const float pitch=.07;
        float cell=(.78-v)/pitch;
        if(cell>=0.&&cell<8.&&uSpine.x>=0){ int ci=int(cell);
          vec2 gq=vec2(fract(cell),side>0.?1.-fu:fu); gq=vec2(gq.x*.8+.1,gq.y*1.15-.07);
          vec2 gs=vec2(fy/pitch/.2413/16.,1./BW/6.*fx);
          if(gq.y>0.&&gq.y<1.) gilt=max(gilt,glyph(spineChar(vF.x,int(sec),slot,ci),gq,vec2(gs.x,0.),vec2(0.,gs.y))); }
        // Fade grain to its mean so disabling detail does not change brightness.
        float grain=n2(vec2(q.x*900.,q.y*700.+R.z*99.));
        book*=1.+.28*(grain-.5)*(1.-smoothstep(.0004,.002,fx));
        gilt*=det;
      }
      book=mix(book,vec3(.122,.088,.068)*(.82+.36*rnd(uvec3(id.x,id.y,uint(int(bay)*8+int(sh))+5000000u)).x),smoothstep(.9,3.2,fx/BW)*.85);
      book=mix(book*shade,vec3(.62,.47,.22)*(.6+.4*shade),gilt*(.45+.55*R.z));
      if(v>1.) book=mix(book*.3,vec3(.012),det);                  // gap above the books
    } else {
      // Continuous recessed wood, without seams at individual book positions.
      float grain=n2(vec2(X*3.,y*95.));
      float edge=min(min(q.x-UPR,BAY-q.x),q.y-IN1);
      book=WOOD*(.24+.14*grain)*mix(.45,1.,smoothstep(0.,.04,edge));
    }
    float inner=mix(.42,1.,smoothstep(PITCH,PITCH-.10,q.y));    // shadow of the shelf above
    // Filter the recessed shelf edge as it shrinks below a pixel.
    vec2 halfPixel=.5*max(vec2(fx,fy),vec2(.00001));
    vec2 edge=min(q-vec2(UPR,IN1),vec2(BAY,PITCH)-q);
    vec2 coverage=smoothstep(-halfPixel,halfPixel,edge);
    book=mix(WOOD*.44,book*inner,coverage.x*coverage.y);
    float wood=.8+.4*n2(vec2(X*(cB>cU?3.:70.),y*(cB>cU?90.:4.)))*(1.-smoothstep(.02,.1,fx));
    c=mix(book,WOOD*wood*1.25,w);
    c=lit(c,y,WALK,N)*1.35;
    if(me){ c=c*1.9+vec3(.10,.065,.02); float ed=min(min(fu,1.-fu)*BW,min(v,1.-v)*.2413); c=mix(vec3(1.5,1.02,.38),c,smoothstep(.0012,.0012+fx+.0006,ed)); }
  } else {
    // plaster above the shelves and around the rest area
    float mot=n2(vec2(X*1.7,y*1.7))*.10+n2(vec2(X*9.,y*9.))*.05; c=PLASTER*(.90+mot);
    if(rest){
      bool near=uBlurX<.25&&abs(vF.x)<=${KM}&&abs(sec-floor(cameraPosition.x/LS+.5-SH/LS))<1.5;
      bool stair=r>(float(vF.x)==uI.y?1.45:.15)&&r<2.75&&y<2.5, door=r>6.3&&r<7.5&&y<2.15;
      if((stair||door)&&near) discard;
      if((stair||door)&&bl<=0.){ c=door?vec3(1.1,.85,.55):vec3(.55,.50,.40); c*=.35+.65*y/2.3; c*=mix(.25,1.,uLight); outColor=vec4(finish(c,vRel,.3),1.); return; }
      if(!near){ float dc=length(vec2(r-4.3,y-1.70)); c=mix(vec3(1.1,1.08,.98),c,smoothstep(.95,.95+fx,dc)); if(r>7.85&&r<9.35&&y>.75&&y<2.35) c=vec3(.85,.83,.72); if(r>9.9&&r<11.3&&y<2.05) c=vec3(.06,.13,.13); }
      float trim=0.; if(r>0.&&r<2.9&&y<2.65) trim=1.; if(r>6.18&&r<7.62&&y<2.27) trim=1.; c=mix(c,vec3(.10,.17,.16),trim);
      if(y<.12) c=WOOD;
    } else if(y<top+.14) c=WOOD*1.5*(.8+.4*step(top+.09,y));
    c*=1.-.5*(1.-smoothstep(.004,.004+fy,abs(y-RULE_BOTTOM)))-.5*(1.-smoothstep(.004,.004+fy,abs(y-RULE_TOP)));
    // the storey number, one digit per cell
    const float CW=LS/${CELLS}.; float v=(y-NUMBER_BASE)/(2.*CW);
    float cont=xs/CW; int cell=int(floor(cont)); int g=(((uSecIndex+int(sec))%${LOOP}+${LOOP})%${LOOP})*${CELLS}+cell;
    float u=cont-float(cell); if(side>0.){ g=${CELLS * LOOP}-1-g; u=1.-u; }
    vec2 gx=vec2(fx/CW*.5/16.,0.), gy=vec2(0.,fy/(2.*CW)/6.);
    if(v>0.&&v<1.){
      float a=0., faint=1.;
      if(g<${ND}){ int p=${ND}-1-g; a=glyph(48+digitAt(p),vec2(.25+.5*u,v),gx,gy); if(p>uTop) faint=.13;
        if(p%3==0&&p>0&&u>.80) a=max(a,glyph(44,vec2(.5+(u-.92)*.5,v+.05),gx,gy)); }
      else if((g-${ND})%6==3) a=glyph(127,vec2(.25+.5*u,v),gx,gy);
      float lod=smoothstep(.35,1.2,fx/CW); c=mix(c,INK,mix(a,.26,lod)*faint*.94);
    }
    c=lit(c,y,WALK,N)*1.25; c*=mix(.6,1.,smoothstep(H-SLAB,H-SLAB-.25,y));
  }
  if(bl>0.){ vec3 b=lit(smeared(X,y,fx,fy),y,WALK,N)*1.3*mix(.6,1.,smoothstep(H-SLAB,H-SLAB-.25,y)); c=mix(c,b,bl); }
  outColor=vec4(finish(c,vRel,glow),1.);
}`.replaceAll('IN1', f(IN)));

/* ── furnished rest areas: merged boxes, instanced per storey / side / section ── */
const boxes = [], signs = [];
{
  const P = [.60, .61, .53], T = [.10, .17, .16], W = [.115, .066, .04], TILE = [.62, .72, .70], METAL = [.35, .38, .37], LAMP = [5, 4.1, 2.9], LIN = [.72, .70, .62], TOP = H - SLAB;
  // r along the wall, y up, d into the wall; room picks the lamp: 0 corridor, 1 stairs, 2 washroom, 3 bedroom
  const b = (r0, r1, y0, y1, d0, d1, c, room) => boxes.push([r0, r1, y0, y1, d0, d1, c, room]);
  // stairs: 12 steps up on the left to a half landing, 12 more back towards you on the right
  const rise = H / 24;
  b(0, .15, 0, H, .01, 5.3, P, 1); b(2.75, 2.95, 0, H, .01, 5.3, P, 1); b(0, 2.95, 0, H, 5.1, 5.3, P, 1);
  b(.15, 2.75, 2.5, TOP - .01, .01, .16, P, 1);   // stops below the next storey's threshold
  b(.15, 2.75, -SLAB, 0, 0, .32, W, 1);
  // The flight and its rails belong to the storey they rise from.
  b(.15, 2.75, H / 2 - .16, H / 2, 3.9, 5.1, W, -1); b(1.0, 1.9, H / 2 + 2.3, H / 2 + 2.42, 5.02, 5.1, LAMP, -1);
  for (let k = 0; k < 12; k++) {
    const d0 = .3 + .3 * k, ya = (k + 1) * rise, yb = H - (k + 1) * rise, c = k & 1 ? W : [.135, .08, .05];
    b(.15, 1.45, ya - .17, ya, d0, d0 + .32, c, -1); b(1.45, 2.75, yb - .17, yb, d0, d0 + .32, c, -1);
    if (k % 3 == 1) { b(1.41, 1.44, ya, ya + .84, d0 + .13, d0 + .16, T, -1); b(1.46, 1.49, yb, yb + .84, d0 + .13, d0 + .16, T, -1); }
  }
  // rooms behind the wall
  b(2.95, 5.85, -SLAB, 0, .0, 6.8, TILE, 2); b(5.85, 11.93, -SLAB, 0, .0, 6.8, [.16, .10, .065], 3);
  b(2.95, 5.85, TOP - .04, TOP - .01, .01, 6.8, P, 2); b(5.85, 11.93, TOP - .04, TOP - .01, .01, 6.8, P, 3);
  b(2.95, 5.8, 0, TOP, .01, .2, TILE, 2); b(5.8, 6.3, 0, TOP, .01, .2, P, 3); b(7.5, 11.93, 0, TOP, .01, .2, P, 3); b(6.3, 7.5, 2.15, TOP, .01, .2, P, 3);
  b(2.95, 5.8, 0, TOP, 6.8, 7, TILE, 2); b(5.8, 11.93, 0, TOP, 6.8, 7, P, 3); b(11.73, 11.93, 0, TOP, .2, 6.8, P, 3); b(2.95, 3.0, 0, TOP, .2, 6.8, TILE, 2);
  for (const [d0, d1, y0] of [[.2, 2.4, 0], [3.4, 6.8, 0], [2.4, 3.4, 2.15]]) { b(5.8, 5.85, y0, TOP, d0, d1, TILE, 2); b(5.85, 5.9, y0, TOP, d0, d1, P, 3); }
  b(8.2, 9.6, TOP - .08, TOP - .02, 3.0, 3.6, LAMP, 3); b(3.9, 4.9, TOP - .08, TOP - .02, 3.2, 3.6, LAMP, 2);
  // seven beds
  const bed = (r0, r1, d0, d1, pr0, pr1, pd0, pd1) => { b(r0, r1, .12, .34, d0, d1, T, 3); b(r0 + .03, r1 - .03, .34, .52, d0 + .03, d1 - .03, LIN, 3);
    const hd = d1 - d0 > r1 - r0; hd ? b(r0 - .01, r1 + .01, .30, .56, d0 - .01, d1 - .6, [.20, .30, .33], 3) : b(r0 - .01, r1 - .6, .30, .56, d0 - .01, d1 + .01, [.20, .30, .33], 3);
    b(pr0, pr1, .52, .63, pd0, pd1, [.9, .88, .8], 3);
    for (const rr of [r0, r1 - .06]) for (const dd of [d0, d1 - .06]) b(rr, rr + .06, 0, .14, dd, dd + .06, METAL, 3);
    hd ? b(r0, r1, .3, .95, d1 - .02, d1 + .03, T, 3) : b(r1 - .02, r1 + .03, .3, .95, d0, d1, T, 3); };
  for (let k = 0; k < 4; k++) { const r = 6.05 + 1.15 * k; bed(r, r + .9, 4.7, 6.7, r + .15, r + .75, 6.2, 6.6); }
  for (let k = 0; k < 3; k++) { const d = .7 + 1.3 * k; bed(9.73, 11.68, d, d + .9, 11.2, 11.58, d + .15, d + .75); }
  // washroom: shower stall, basin with mirror, toilet
  const GLASS = [.45, .60, .60];
  b(3.0, 4.3, 0, .08, 5.5, 6.8, [.8, .85, .82], 2); b(4.28, 4.32, .08, 2.1, 5.5, 6.8, GLASS, 2); b(3.0, 3.35, .08, 2.1, 5.48, 5.52, GLASS, 2);
  b(3.02, 3.07, 1.0, 2.2, 6.1, 6.15, METAL, 2); b(3.02, 3.35, 2.15, 2.2, 6.1, 6.15, METAL, 2); b(3.25, 3.45, 2.10, 2.15, 6.02, 6.23, METAL, 2); b(3.02, 3.12, 1.05, 1.15, 6.0, 6.25, METAL, 2);
  b(3.0, 3.5, .78, .92, 3.0, 3.8, [.85, .87, .84], 2); b(3.0, 3.2, 0, .78, 3.3, 3.5, [.85, .87, .84], 2); b(3.0, 3.03, 1.15, 2.05, 2.95, 3.85, [.95, 1.1, 1.1], 2); b(3.05, 3.2, .92, 1.05, 3.38, 3.42, METAL, 2);
  b(3.0, 3.2, .4, .85, 1.1, 1.6, [.85, .87, .84], 2); b(3.0, 3.65, .0, .42, 1.17, 1.53, [.85, .87, .84], 2);
  // kiosk
  const K = [.045, .115, .115];
  b(9.9, 11.3, 0, .95, -.42, 0, K, 0); b(9.9, 11.3, 1.62, 2.05, -.42, 0, K, 0); b(9.9, 10.02, .95, 1.62, -.42, 0, K, 0); b(11.18, 11.3, .95, 1.62, -.42, 0, K, 0); b(10.6, 10.68, .95, 1.62, -.42, 0, K, 0);
  b(10.02, 11.18, .95, 1.62, -.06, 0, [.10, .12, .11], 0); b(9.86, 11.34, .93, .97, -.50, 0, [.45, .36, .18], 0); b(9.86, 11.34, 2.05, 2.09, -.46, 0, [.45, .36, .18], 0);
  b(10.02, 10.6, .95, 1.62, -.30, -.06, [.02, .05, .05], 0);
  // clock rim, notice frame, return slot
  b(7.80, 9.40, .70, 2.40, -.035, 0, T, 0); b(8.1, 9.1, .30, .56, -.05, 0, [.45, .36, .18], 0); b(8.2, 9.0, .42, .48, -.055, -.03, [.005, .005, .005], 0);
  // printed panels: r0 r1 y0 y1 d, then atlas px x y w h (of 2048), then glow
  signs.push([3.35, 5.25, .75, 2.65, -.045, 0, 0, 1024, 1024, 0], [7.86, 9.34, .76, 2.34, -.045, 1024, 0, 1024, 1093, 0],
    [10.05, 10.57, 1.0, 1.58, -.305, 0, 1024, 512, 571, 1], [6.2, 7.6, 2.29, 2.52, -.01, 0, 1600, 960, 158, 1], [.75, 2.15, 2.53, 2.58 + .13, -.01, 0, 1762, 960, 123, 1]);
}
const MOD_VS = /* glsl */`
in vec3 iM; in vec4 aCol; in vec2 aUv; out vec3 vL,vN,vRel; out vec4 vC; out vec2 vUv; flat out ivec3 vM;
void main(){
  vL=position; vN=normal; vC=aCol; vUv=aUv; vM=ivec3(iM); float s=iM.z+uSecRel;
  vec3 w=vec3(s*LS+SH+position.x,position.y+iM.x*H,iM.y*(EDGE+WALK+position.z)); vRel=w-cameraPosition;
  bool topFloor=iM.x==uI.y;
  bool hiddenStair=aCol.a==-1. && topFloor;
  if(aCol.a<0.) vC.a=1.;
  gl_Position=(hiddenStair||uBlurX>=.25||iM.x<uI.x||iM.x>uI.y||s*LS<uX.x-1.||s*LS+LS>uX.y+1.)?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.);
  gl_Position.z+=gl_Position.w*(aUv.x+aUv.y>0.?-5e-6:aCol.a<.5?-2.5e-6:2.5e-6);
}`.replace('in vec3 iM;', 'uniform float uSecRel; in vec3 iM;');
U.uSecRel = { value: 0 };
const MOD_LIGHT = /* glsl */`
vec3 roomLit(vec3 a,vec3 p,vec3 n,float room){
  if(room<.5) return lit(a,p.y,WALK+p.z,n)*1.25;
  vec3 l=room<1.5?vec3(1.45,H*.5+2.25,4.7):room<2.5?vec3(4.4,3.0,3.4):vec3(8.9,3.0,3.3);
  vec3 E=vec3(0.); float hi=room<1.5?0.:mix(.10,1.,uLight);
  for(int k=0;k<(room<1.5?2:1);k++){ vec3 L=l-vec3(0,float(k)*H,0)-p; float r2=dot(L,L)+.5; E+=vec3(1.,.87,.68)*max(dot(n,L)/sqrt(r2)*.75+.25,0.)*(room<1.5?2.5:7.)/r2*(room<1.5?mix(.35,1.,uLight):hi); }
  if(room<1.5) E+=vec3(1.,.87,.68)*.8*uLight*smoothstep(2.4,0.,p.z);
  return a*(E+mix(vec3(.02,.024,.03),vec3(.16,.17,.16),uLight)); }
`;
const moduleMat = mat(MOD_VS, MOD_LIGHT + /* glsl */`
in vec3 vL,vN,vRel; in vec4 vC; in vec2 vUv; flat in ivec3 vM;
void main(){ vec3 n=normalize(vN),c=vC.rgb; float glow=step(2.,c.r);
  if(glow<.5){ vec3 p=vL*22.; vec2 gp=abs(n.y)>.5?p.xz:abs(n.x)>.5?p.zy:p.xy; float g=mix(n2(gp),.5,smoothstep(.25,1.,length(fwidth(gp)))); c*=.93+.14*g;
    if(vC.a>1.5&&vC.a<2.5&&c.g>.55&&c.r<.75&&c.r>.55){ vec3 q=vL; vec2 t=abs(n.y)>.5?q.xz:abs(n.x)>.5?q.zy:q.xy; float fw=length(fwidth(t)); c*=1.-.35*max(pulse(t.x,.15,.005,fw),pulse(t.y,.15,.005,fw)); }
    c=roomLit(c,vL,n,vC.a); } else c*=mix(vC.a<1.5?.5:.05,1.,uLight);
  outColor=vec4(finish(c,vRel,glow),1.); }`);
const signMat = mat(MOD_VS, MOD_LIGHT + /* glsl */`
uniform sampler2D uSigns; in vec3 vL,vN,vRel; in vec4 vC; in vec2 vUv; flat in ivec3 vM;
void main(){ vec2 uv=vUv; vec4 t=texture(uSigns,uv); if(t.a<.5) discard; vec3 c=t.rgb*t.rgb;
  c=vC.a>.5?c*mix(1.1,1.5,uLight):lit(c,vL.y,WALK+vL.z,vec3(0,0,-1))*1.5; outColor=vec4(finish(c,vRel,vC.a*.5),1.); }`);

function moduleGeo() {
  const p = [], n = [], c = [], ix = [];
  const face = (v, nn, col, room) => { const b = p.length / 3; for (const q of v) { p.push(...q); n.push(...nn); c.push(...col, room); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const [a, A, y, Y, d, D, col, room] of boxes) {
    face([[a, y, d], [A, y, d], [A, Y, d], [a, Y, d]], [0, 0, -1], col, room); face([[a, y, D], [A, y, D], [A, Y, D], [a, Y, D]], [0, 0, 1], col, room);
    face([[a, y, d], [a, Y, d], [a, Y, D], [a, y, D]], [-1, 0, 0], col, room); face([[A, y, d], [A, Y, d], [A, Y, D], [A, y, D]], [1, 0, 0], col, room);
    face([[a, Y, d], [A, Y, d], [A, Y, D], [a, Y, D]], [0, 1, 0], col, room); face([[a, y, d], [A, y, d], [A, y, D], [a, y, D]], [0, -1, 0], col, room);
  }
  const T = [.10, .17, .16], at = (a, q, d) => [4.3 + Math.cos(a) * q, 1.70 + Math.sin(a) * q, d];
  for (let i = 0; i < 64; i++) { const a = i / 64 * 2 * Math.PI, b = (i + 1) / 64 * 2 * Math.PI, m = (a + b) / 2, o = [Math.cos(m), Math.sin(m), 0];
    face([at(a, .93, -.08), at(b, .93, -.08), at(b, 1.02, -.08), at(a, 1.02, -.08)], [0, 0, -1], T, 0); face([at(a, 1.02, -.08), at(b, 1.02, -.08), at(b, 1.02, 0), at(a, 1.02, 0)], o, T, 0); face([at(a, .93, -.08), at(b, .93, -.08), at(b, .93, -.04), at(a, .93, -.04)], o.map(v => -v), T, 0); }
  for (const [r0, r1, ya, yb] of [[1.40, 1.45, .92, H / 2 + .92], [1.45, 1.50, H + .85, H / 2 + .85]]) {        // sloped handrails
    const q = (r, d, up) => [r, (d < 1 ? ya : yb) + up, d < 1 ? .3 : 3.9], w = .06;
    face([q(r0, 0, 0), q(r1, 0, 0), q(r1, 2, 0), q(r0, 2, 0)], [0, 1, 0], T, -1); face([q(r0, 0, -w), q(r1, 0, -w), q(r1, 2, -w), q(r0, 2, -w)], [0, -1, 0], T, -1);
    face([q(r0, 0, 0), q(r0, 0, -w), q(r0, 2, -w), q(r0, 2, 0)], [-1, 0, 0], T, -1); face([q(r1, 0, 0), q(r1, 0, -w), q(r1, 2, -w), q(r1, 2, 0)], [1, 0, 0], T, -1); face([q(r0, 0, 0), q(r1, 0, 0), q(r1, 0, -w), q(r0, 0, -w)], [0, 0, -1], T, -1);
  }
  return geoOf(p, n, c, null, ix);
}
function signGeo(side) {          // text must read correctly on both sides, so each side gets its own mirroring
  const p = [], n = [], c = [], uv = [], ix = [];
  for (const [r0, r1, y0, y1, d, x, y, w, h, glow] of signs) {
    const b = p.length / 3, L = x / 2048, R = (x + w) / 2048, T = 1 - y / 2048, B = 1 - (y + h) / 2048, [a, z] = side > 0 ? [R, L] : [L, R];
    p.push(r0, y0, d, r1, y0, d, r1, y1, d, r0, y1, d); uv.push(a, B, z, B, z, T, a, T);
    for (let i = 0; i < 4; i++) { n.push(0, 0, -1); c.push(1, 1, 1, glow); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return geoOf(p, n, c, uv, ix, [side]);
}
function geoOf(p, n, c, uv, ix, sides = [1, -1]) {
  const g = new THREE.InstancedBufferGeometry(), at = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  at('position', p, 3); at('normal', n, 3); at('aCol', c, 4); at('aUv', uv || new Array(p.length / 3 * 2).fill(0), 2); g.setIndex(ix);
  const inst = []; for (let i = 0; i <= KM; i++) for (const f of i ? [i, -i] : [0]) for (const s of sides) for (const k of [0, -1, 1]) inst.push(f, s, k);
  g.setAttribute('iM', new THREE.InstancedBufferAttribute(new Float32Array(inst), 3)); g.instanceCount = inst.length / 3; return g;
}

/* railing posts, instanced around the camera */
const postMat = mat(/* glsl */`
in vec3 iM; out vec3 vL,vN,vRel;
void main(){ float x=(floor(cameraPosition.x/(BAY))+iM.z)*BAY; vec3 w=vec3(x+position.x*(1.+uSmear/.05),position.y+iM.x*H,iM.y*(EDGE+position.z)); vL=vec3(w.x,position.y,position.z); vN=normal; vRel=w-cameraPosition;
  gl_Position=(iM.x<=uI.x||iM.x>uI.y||x<uX.x||x>uX.y||uBlurX>.25)?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`, /* glsl */`
in vec3 vL,vN,vRel; void main(){ vec3 n=normalize(vN); outColor=vec4(finish(lit(vec3(.13,.24,.22),max(vL.y,.2),vL.z+.2,n),vRel,0.),.05/(.05+uSmear)); }`, { transparent: true });

/* the last walls: ground, roof and the two ends, only when you are close to them */
const capMat = mat(/* glsl */`out vec3 vP,vRel,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vRel=w.xyz-cameraPosition; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`, /* glsl */`
in vec3 vP,vRel,vN; void main(){ vec3 n=abs(normalize(vN)); vec2 t=n.y>.5?vP.xz:vP.zy; vec2 fw=fwidth(t); float g=max(pulse(t.x,2.,.02,fw.x),pulse(t.y,2.,.02,fw.y));
  float s=n2(t*.6)*.2+n2(t*7.)*.12*(1.-smoothstep(.02,.2,fw.x)); vec3 c=vec3(.27,.30,.28)*(.8+s)*(1.-.5*g)*mix(vec3(.05,.06,.08),vec3(.95,.92,.80),uLight); outColor=vec4(finish(c,vRel,0.),1.); }`, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 60 });

/* what the far side becomes once individual storeys are too fast to see */
const streakMat = mat(/* glsl */`out vec3 vP,vRel; void main(){ vec3 w=vec3(cameraPosition.x+position.x*VIEW,cameraPosition.y+position.y*VIEW,position.z*(EDGE-.3)); vP=w; vRel=w-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`, /* glsl */`
in vec3 vP,vRel; void main(){
  float X=vP.x,fw=fwidth(X); vec3 dir=normalize(vRel);
  float a=n1(X*6.)*(1.-smoothstep(.05,.3,fw))+n1(X*1.7+40.)*(1.-smoothstep(.2,1.,fw))+n1(X*.4+90.);
  float y=vP.y*.012+uFlow, col=floor(X*2.5); float dash=n2(vec2(col*.77,y*(1.+rnd(uvec3(int(col)+90000,5,5)).x*2.)));
  dash=pow(dash,3.)*(1.-smoothstep(.15,.8,fw));
  vec3 warm=vec3(.24,.17,.09), cold=vec3(.06,.19,.27), deep=vec3(.26,.055,.045);
  vec3 tint=uHue<1.?mix(warm,cold,uHue):mix(cold,deep,min(uHue-1.,1.));
  a=a/2.4; vec3 c=tint*(.05+.95*a*a*a)+tint*dash*1.7; c*=mix(.25,1.,uLight);
  outColor=vec4(finish(c,vRel,0.),uStreak); }`, { transparent: true, depthWrite: false });

/* haze in every direction, behind everything */
const skyMat = mat(/* glsl */`out vec3 vRel; void main(){ vRel=position; gl_Position=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); }`, /* glsl */`
in vec3 vRel; void main(){ outColor=vec4(pow(1.-exp(-hazeColor(normalize(vRel))*1.55),vec3(1./2.2)),1.); }`, { depthWrite: false, depthTest: false });

function buildWorld(scene) {
  const add = (g, m, o = 0) => { const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.renderOrder = o; scene.add(x); return x; };
  const TOP = H - SLAB, bar = (y, d, h, w) => [[y, d, y, d + w, -1, 0, 4], [y + h, d, y + h, d + w, 1, 0, 4], [y, d, y + h, d, 0, -1, 4], [y, d + w, y + h, d + w, 0, 1, 4]];
  const W = {}; add(new THREE.BoxGeometry(10, 10, 10), skyMat, -1);
  W.wall = add(stripGeo([[0, WALK, TOP, WALK, 0, -1, 3]]), wallMat, 1);
  W.structure = add(stripGeo([[0, 0, 0, WALK, 1, 0, 0], [TOP, 0, TOP, WALK, -1, 0, 1], [-SLAB, 0, 0, 0, 0, -1, 2], ...bar(RAIL - .06, .04, .06, .09), ...bar(.76, .07, .03, .03), ...bar(.46, .07, .03, .03), ...bar(.10, .06, .05, .05)]), structureMat, 0);
  const pg = new THREE.InstancedBufferGeometry().copy(new THREE.BoxGeometry(.05, RAIL - .05, .05).translate(0, (RAIL - .05) / 2, .085));
  const inst = []; for (let i = -28; i <= 28; i++) for (const s of [1, -1]) for (let k = -26; k <= 26; k++) inst.push(i, s, k);
  pg.setAttribute('iM', new THREE.InstancedBufferAttribute(new Float32Array(inst), 3)); pg.instanceCount = inst.length / 3;
  W.posts = add(pg, postMat); W.modules = add(moduleGeo(), moduleMat); W.signA = add(signGeo(1), signMat); W.signB = add(signGeo(-1), signMat);
  const pl = new THREE.PlaneGeometry(1, 1);
  W.ground = add(pl, capMat); W.ground.rotation.x = -Math.PI / 2; W.ground.scale.set(2 * VIEW, 2 * WALL + 14, 1);
  W.roof = add(pl, capMat); W.roof.rotation.x = Math.PI / 2; W.roof.scale.set(2 * VIEW, 2 * WALL, 1);
  W.endA = add(pl, capMat); W.endB = add(pl, capMat); for (const e of [W.endA, W.endB]) { e.rotation.y = Math.PI / 2; e.scale.set(2 * WALL, 2600, 1); }
  const q = z => [-1, -1, z, 1, -1, z, 1, 1, z, -1, 1, z], sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute([...q(1), ...q(-1)], 3)); sg.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  W.streak = add(sg, streakMat, 5);
  return W;
}

/* ── sideways motion blur ──
   One pass over the finished picture. Each pixel's depth gives its place in the
   world; averaging the picture along the path that place covered while the
   shutter was open blurs near things more than far ones, everything by the same rule. */
function makeSmear(renderer) {
  const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType), rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, depthTexture: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const u = { tex: { value: rt.texture }, dep: { value: depth }, col: { value: new THREE.Vector4() }, nf: { value: new THREE.Vector2() }, B: { value: 0 } }, vp = new THREE.Matrix4(), size = new THREE.Vector2();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'out vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: /* glsl */`
    precision highp float; in vec2 v; out vec4 o; uniform sampler2D tex; uniform highp sampler2D dep; uniform vec4 col; uniform vec2 nf; uniform float B;
    void main(){
      float z=texture(dep,v).r*2.-1., w=2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x)); vec2 c=(v*2.-1.)*w; vec3 s=vec3(0.); float n=0.;
      float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      for(int i=0;i<24;i++){ float t=((float(i)+.5+j)/24.-.5)*B, k=w+t*col.w; if(k<nf.x) continue; vec2 q=(c+t*col.xy)/k*.5+.5; if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) continue;
        vec3 a=textureLod(tex,q,0.).rgb; s+=a*a; n+=1.; }
      o=vec4(n>0.?sqrt(s/n):texture(tex,v).rgb,1.); }` })); quad.frustumCulled = false;
  const scene2 = new THREE.Scene(), cam2 = new THREE.Camera(); scene2.add(quad);
  return (scene, camera, B) => {
    if (B < .002) { renderer.render(scene, camera); return; }
    renderer.getDrawingBufferSize(size); if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const e = vp.elements; u.col.value.set(e[0], e[1], e[2], e[3]); u.nf.value.set(camera.near, camera.far); u.B.value = B;
    renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(scene2, cam2);
  };
}

/* ── textures drawn at start-up ── */
function glyphAtlas(font, digitFont) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 768; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 768); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let k = 0; k < 96; k++) {
    const x = (k & 15) * 128 + 64, y = (k >> 4) * 128;
    if (k == 95) { g.beginPath(); g.moveTo(x, y + 44); g.lineTo(x + 16, y + 64); g.lineTo(x, y + 84); g.lineTo(x - 16, y + 64); g.fill(); continue; }
    const ch = String.fromCharCode(32 + k), num = ch >= '0' && ch <= '9'; g.font = num ? `600 112px ${digitFont}` : `100px ${font}`; g.fillText(ch, x - (num ? 3 : 0), y + (num ? 104 : 98), num ? 50 : 100);
  }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}
const NOTICE = [
  'This Hell is based upon a short story by Jorge Luis Borges from your world called “The Library of Babel.” Here you will find all the books that can possibly be written. When you are ready to leave, find the book describing your earthly life story (without errors, e.g., in spelling, grammar, etc.) and submit the story through the slot below this sign. If the story is accepted, you will be admitted into a glorious heaven filled with wonders and joys beyond your imagination. During your stay you may be interested in reading a book on Zoroastrianism. By special arrangement, there is one on every floor. The other books are randomized. The food kiosk will provide whatever you would like to eat. Just ask for it. We would ask that you please follow a few simple rules during your stay in Hell:',
  'Please be kind. Treat others as you would like to be treated. Failure to do this will bring unhappiness and misery to you and your fellow citizens.',
  'Do not get discouraged. Remember nothing lasts forever. Someday this will be a distant memory.',
  'Please leave towels on the floor if you wish them to be cleaned. Hang up those you wish to use again.',
  'Books not in your possession will be returned to their original place on the stacks every night. A book will be considered in your possession if you are touching it.',
  'If you are killed you will be restored to life on the following day. Please try to avoid death as much as possible.',
  'All contracts, bonds, commitments, covenants, pledges, and promises entered into prior to your entering Hell are null and void. This includes, but is not limited to: debt, marriage, natural births and adoptions, requirements of citizenship, military obligations, student loans, etc.',
  'Remember you are never really alone. Although it may feel like it for very long stretches of time.',
  'Please don’t write on, mark, or mar library materials. Although repairs are made nightly, we would like to keep repairs to a minimum.',
  'Lastly, you are here to learn something. Don’t try to figure out what it is. This can be frustrating and unproductive.',
  'We hope you enjoy your stay here. We have done all we can to make your stay a pleasant and instructive one.'
];

function drawNotice(g, display, body) {
  g.save();
  g.translate(1024, 0);
  g.fillStyle = '#EDE7D2';
  g.fillRect(0, 0, 1024, 1093);
  g.fillStyle = '#142725';
  g.font = `60px ${display}`;
  g.fillText('Welcome to Hell.', 40, 78);
  g.fillRect(40, 98, 944, 4);

  // Fit the actual loaded typeface, including when local fallback fonts are used.
  for (let size = 26; size >= 12; size--) {
    const font = `500 ${size}px ${body}`, leading = Math.ceil(size * 1.24);
    g.font = font;
    let y = 122 + size;
    const rows = [];
    NOTICE.forEach((paragraph, i) => {
      const rule = i > 0 && i < NOTICE.length - 1;
      const x = rule ? 78 : 40;
      if (rule) rows.push({ text: i + '.', x: 40, y, number: true });
      let line = '';
      for (const word of paragraph.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (g.measureText(next).width <= 984 - x) line = next;
        else {
          rows.push({ text: line, x, y });
          y += leading;
          line = word;
        }
      }
      rows.push({ text: line, x, y });
      y += leading + 9;
    });
    if (y - leading > 1060) continue;
    for (const row of rows) {
      g.font = row.number ? `700 ${size}px ${body}` : font;
      g.fillStyle = row.number ? '#855710' : '#142725';
      g.fillText(row.text, row.x, row.y);
    }
    break;
  }
  g.restore();
}
function signAtlas(display, body) {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d');
  drawNotice(g, display, body);
  g.fillStyle = '#06201F'; g.fillRect(0, 1024, 512, 571); g.fillStyle = '#F2C262'; g.font = `68px ${display}`; g.fillText('Hungry?', 40, 1130); g.font = `500 38px ${body}`; g.fillStyle = '#BFE3DA'; g.fillText('Ask for anything.', 40, 1200); g.fillText('Press E', 40, 1540);
  g.strokeStyle = '#F2C262'; g.lineWidth = 8; g.beginPath(); g.arc(256, 1370, 80, 0, Math.PI); g.closePath(); g.stroke(); for (const dx of [-30, 0, 30]) { g.beginPath(); g.moveTo(256 + dx, 1345); g.quadraticCurveTo(240 + dx, 1315, 256 + dx, 1285); g.stroke(); }
  for (const [t, yy, h] of [['Beds and showers', 1600, 158], ['Stairs', 1762, 123]]) { g.fillStyle = '#17332F'; g.fillRect(0, yy, 960, h); g.fillStyle = '#F6DFA6'; g.font = `${h * .56}px ${display}`; g.textAlign = 'center'; g.fillText(t, 480, yy + h * .69); g.textAlign = 'left'; }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
  t.clock = (secs, l1, l2) => {
    g.clearRect(0, 0, 1024, 1024); g.save(); g.translate(512, 512); g.fillStyle = '#F1EDDD'; g.beginPath(); g.arc(0, 0, 511, 0, 7); g.fill();
    g.fillStyle = '#142725'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 60; i++) { g.save(); g.rotate(i * Math.PI / 30); g.fillRect(i % 5 ? -2 : -6, -492, i % 5 ? 4 : 12, i % 5 ? 18 : 40); g.restore(); }
    g.font = `92px ${display}`; for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; g.fillText(i, Math.sin(a) * 385, -Math.cos(a) * 385 + 6); }
    g.fillStyle = '#17332F'; g.fillRect(-215, 120, 430, 112); g.fillStyle = '#F6DFA6'; g.font = `600 34px ${body}`; g.fillText(l1, 0, 152); g.font = `600 42px ${body}`; g.fillText(l2, 0, 200, 410);
    const hand = (a, l, w, col) => { g.save(); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(-w, 60); g.lineTo(-w * .5, -l); g.lineTo(w * .5, -l); g.lineTo(w, 60); g.fill(); g.restore(); };
    hand(secs / 43200 * 2 * Math.PI, 250, 17, '#142725'); hand(secs / 3600 * 2 * Math.PI, 400, 11, '#142725'); hand(secs / 60 * 2 * Math.PI, 440, 4, '#B4531B'); g.fillStyle = '#142725'; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.restore(); t.needsUpdate = true;
  };
  return t;
}
