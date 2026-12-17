// WebGL2-Renderer: Pixel-Szene in niedriger Auflösung, HDR-Licht mit Schatten, Bloom und Post-Effekte.
export const VIEW_H = 324;
const PARTS = 16384, STRIDE = 16, MAX = 20000, LSTRIDE = 8, LMAX = 400;

export interface UV { u0: number; v0: number; u1: number; v1: number; w: number; h: number }
export type RGB = readonly [number, number, number];
export const Mode = { Lit: 0, Alpha: 1, Add: 2, Reflect: 3 } as const;

/** Ringpuffer mit Startwerten der Partikel, siehe Fx */
export interface ParticleRing { parts: Float32Array; clock: number; head: number; used: number; total: number; lastDeath: number }
export interface Post {
  aberration: number; glitch: number; slow: number; flash: RGB; hurt: number; flow: number; crt: number; fade: number;
}

const HEAD = `#version 300 es
precision highp float; precision highp int;
`;
const FS_TRI = HEAD + `out vec2 v; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); v=p; gl_Position=vec4(p*2.-1.,0.,1.); }`;

const SPRITE_VS = HEAD + `
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iMisc; layout(location=2) in vec4 iUv; layout(location=3) in vec4 iCol;
uniform vec2 uCam,uRes; out vec2 vUv; out vec4 vCol; out vec2 vWorld; flat out vec2 vMisc;
void main(){ vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)&1); vec2 l=(c-.5)*iPos.zw; float s=sin(iMisc.x),k=cos(iMisc.x);
 vec2 p=iPos.xy+vec2(l.x*k-l.y*s,l.x*s+l.y*k); vWorld=p; vec2 q=(p-uCam)/uRes; gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.);
 vUv=mix(iUv.xy,iUv.zw,c); vCol=iCol; vMisc=iMisc.yz; }`;
const SPRITE_FS = HEAD + `
in vec2 vUv; in vec4 vCol; in vec2 vWorld; flat in vec2 vMisc; out vec4 o;
uniform sampler2D uAtlas,uLight,uRoom; uniform vec2 uRes,uRoomPx;
vec3 soft(vec3 c,float lo,float room){ float m=max(c.r,max(c.g,c.b)); return m>lo?c*((lo+room*(1.-exp((lo-m)/room)))/m):c; }
void main(){ vec4 t=texture(uAtlas,vUv); int m=int(vMisc.x+.5);
 if(m==0||m==3){ if(t.a<.1) discard; float e=step(t.a,.9); vec3 L=soft(texture(uLight,gl_FragCoord.xy/uRes).rgb,1.8,.9);
  vec3 c=t.rgb*vCol.rgb; c=mix(c*(L+.10),c*2.1,e); c=mix(c,vec3(2.2),vMisc.y); float a=vCol.a;
  if(m==3){ float w=texture(uRoom,vWorld/uRoomPx).a; float wet=step(.6,w)*step(w,.9); float fl=step(.9,w); a*=wet*.5+fl*.07; }
  o=vec4(c*a,a);
 } else if(m==1){ float a=t.a*vCol.a; o=vec4(t.rgb*vCol.rgb*a,a); }
 else { float a=t.a*vCol.a; o=vec4(t.rgb*vCol.rgb*a,0.); } }`;

// Partikel: berechnet die Bahn aus Startwerten und Alter, danach geht es durch denselben Fragment-Shader wie Sprites
const PART_VS = HEAD + `
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iLife; layout(location=2) in vec4 iKind; layout(location=3) in vec4 iCol;
uniform vec2 uCam,uRes; uniform float uNow; uniform vec4 uPx,uSmoke; out vec2 vUv; out vec4 vCol; out vec2 vWorld; flat out vec2 vMisc;
void main(){ float t=uNow-iLife.x; gl_Position=vec4(2.,2.,2.,1.); vUv=vec2(0.); vCol=vec4(0.); vWorld=vec2(0.); vMisc=vec2(0.); if(t<0.||t>=iLife.y) return;
 float k=1.-t/iLife.y,d=max(iLife.w,.001); int kind=int(iKind.x+.5); vec2 p=iPos.xy,v=iPos.zw; float z=0.;
 if(kind<2){ float e=exp(-d*t); p+=v*(1.-e)/d; v*=e; z=iKind.y; }
 else { const float G=420.; float h=iKind.y,vz=iKind.z,left=t; for(int i=0;i<5;i++){ float th=(vz+sqrt(vz*vz+2.*G*max(h,0.)))/G,s=min(th,left),e=exp(-d*s); p+=v*(1.-e)/d; v*=e; if(left<=th){ z=max(0.,h+vz*left-.5*G*left*left); break; } left-=th; v*=.6; vz=(G*th-vz)*.42; h=0.; } }
 p.y-=z; vec2 sz=vec2(iLife.z); float rot=0.; vec3 c=iCol.rgb; float a=k; vec4 uv=uPx; float mode=2.;
 if(kind==1){ sz=vec2(max(iLife.z,length(v)*.035),iLife.z*.8); rot=atan(v.y,v.x); c*=1.8; }
 else if(kind==3){ p=floor(p+.5); a=min(1.,k*3.); mode=0.; }
 else if(kind==2){ p=floor(p+.5); a=min(1.,k*2.5); mode=1.; }
 else { sz*=.4+k*.8; c*=1.4; if(iLife.z>4.){ uv=uSmoke; a*=.7; } }
 vec2 q=vec2(gl_VertexID&1,(gl_VertexID>>1)&1),l=(q-.5)*sz; float s=sin(rot),o=cos(rot); vec2 w=p+vec2(l.x*o-l.y*s,l.x*s+l.y*o); vWorld=w; vec2 n=(w-uCam)/uRes; gl_Position=vec4(n.x*2.-1.,1.-n.y*2.,0.,1.);
 vUv=mix(uv.xy,uv.zw,q); vCol=vec4(c,a); vMisc=vec2(mode,0.); }`;

const LIGHT_VS = HEAD + `
layout(location=0) in vec4 iPos; layout(location=1) in vec4 iCol; uniform vec2 uCam,uRes; out vec2 vP; flat out vec4 vL; flat out vec3 vC;
void main(){ vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.; vP=iPos.xy+c*iPos.z; vL=iPos; vC=iCol.rgb;
 vec2 q=(vP-uCam)/uRes; gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0.,1.); }`;
const LIGHT_FS = HEAD + `
in vec2 vP; flat in vec4 vL; flat in vec3 vC; out vec4 o; uniform sampler2D uOcc; uniform vec2 uRoomPx;
void main(){ vec2 dv=vL.xy-vP; float len=length(dv); float d=len/vL.z; if(d>1.) discard; float a=1.-d*d; a*=a;
 if(vL.w>.5){ vec2 u=dv/max(len,.001); float t=15.,s=1.; for(int i=0;i<14&&t<len-2.;i++){ float q=texture(uOcc,(vP+u*t)/uRoomPx).r*64.; s=min(s,(q-.5)*9./t); if(s<.02) break; t+=max(q,3.); } a*=smoothstep(0.,1.,s); }
 o=vec4(vC*a,1.); }`;

const ROOM_FS = HEAD + `
in vec2 v; out vec4 o; uniform sampler2D uRoom,uLight; uniform vec2 uCam,uRes,uRoomPx; uniform float uTime,uBeat,uFlow; uniform vec3 uA,uB; uniform vec4 uWaves[8]; uniform int uWaveN;
vec3 soft(vec3 c,float lo,float room){ float m=max(c.r,max(c.g,c.b)); return m>lo?c*((lo+room*(1.-exp((lo-m)/room)))/m):c; }
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec3 layer(vec2 p,float cs,float bright){ vec2 c=floor(p/cs),f=p-c*cs; float h=h1(c); vec3 r=vec3(0.);
 float st=5.; vec2 sz=vec2(cs-st); if(f.x<sz.x&&f.y<sz.y){ float ed=min(min(f.x,f.y),min(sz.x-f.x,sz.y-f.y));
   vec3 tint=mix(uA,uB,step(.5,fract(h*7.3))); r=vec3(.010,.012,.028)*(1.+h*1.5); if(ed<1.) r+=tint*.10*step(.35,h);
   vec2 w=floor(f/3.); vec2 wf=mod(f,3.); float on=step(.80,h1(w+c*17.)); float tw=step(.06,h1(w+c*3.+floor(uTime*1.4)));
   if(wf.x<2.&&wf.y<1.&&ed>2.) r+=on*tw*mix(vec3(1.,.75,.4),tint,step(.45,h1(w.yx+c)))*.34;
   if(h>.82){ float q=length(f-sz*.5); r+=tint*.6*smoothstep(1.5,0.,abs(q-cs*.2))*(0.6+.4*sin(uTime*2.+h*40.)); } }
 else { r=vec3(.004,.005,.012); float hor=step(sz.y,f.y); float lane=hor>.5?p.x:p.y; float id=hor>.5?c.y:c.x; float sp=(40.+60.*h1(vec2(id,9.)))*(h1(vec2(id,3.))>.5?1.:-1.);
   float car=fract((lane+uTime*sp)/64.+h1(vec2(id,1.))); float mid=hor>.5?f.y-sz.y:f.x-sz.x; if(mid>1.&&mid<4.&&car<.05) r+=(sp>0.?vec3(1.,.16,.25):vec3(1.,.9,.7))*1.0; }
 return r*bright; }
vec3 city(vec2 s){ vec2 p=floor(s+uCam*.35+vec2(uTime*3.,0.)); vec3 a=layer(p,46.,1.); vec2 q=floor(s+uCam*.6+vec2(uTime*5.+300.,120.));
 vec2 c=floor(q/74.); float up=step(.62,h1(c+5.)); vec2 f=mod(q,74.); if(up>.5&&f.x<52.&&f.y<52.){ a=layer(q,74.,1.5); }
 float fog=.5+.5*sin(s.x*.011+uTime*.2)*cos(s.y*.013-uTime*.17); return a*.9+mix(uA,uB,fog)*.016; }
void main(){ vec2 s=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y); vec2 w=s+uCam; vec2 uv=w/uRoomPx; vec2 sc=gl_FragCoord.xy/uRes;
 vec4 t=(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)?vec4(0.):texture(uRoom,uv);
 if(t.a<.1){ o=vec4(city(s),1.); return; }
 vec3 L=soft(texture(uLight,sc).rgb,1.8,.9); bool wet=t.a>.6&&t.a<.9; bool em=t.a<=.6;
 if(em){ float p=.75+.55*uBeat+.25*sin(uTime*1.5-(w.x+w.y)*.03); o=vec4(t.rgb*1.5*p,1.); return; }
 vec3 c=t.rgb*(L+.07);
 if(wet){ float rp=sin(w.y*.55+uTime*2.2)*1.6+sin(w.x*.21+uTime*1.3); vec3 R=texture(uLight,sc+vec2(rp,9.)/uRes).rgb; vec3 q=R/(1.+R*.55); c=t.rgb*L*.34+q*q*.15+q*.03; }
 vec2 g=abs(mod(w,16.)-8.); float line=step(7.4,max(g.x,g.y)); float e=.008+.02*uBeat*uFlow;
 for(int i=0;i<uWaveN;i++){ float d=length(w-uWaves[i].xy)-uWaves[i].z; e+=exp(-d*d*.006)*min(uWaves[i].w*.09,.7); }
 if(t.r+t.g+t.b>.12) c+=line*e*uA; o=vec4(c,1.); }`;

const DOWN_FS = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uFirst;
void main(){ vec3 c=(texture(uT,v+uPx*vec2(-1,-1)).rgb+texture(uT,v+uPx*vec2(1,-1)).rgb+texture(uT,v+uPx*vec2(-1,1)).rgb+texture(uT,v+uPx*vec2(1,1)).rgb)*.125+texture(uT,v).rgb*.5;
 if(uFirst>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.45,1.3,l); c=min(c,vec3(7.)); } o=vec4(c,1.); }`;
const UP_FS = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uK;
void main(){ vec3 c=texture(uT,v).rgb*4.; c+=(texture(uT,v+uPx*vec2(1,0)).rgb+texture(uT,v-uPx*vec2(1,0)).rgb+texture(uT,v+uPx*vec2(0,1)).rgb+texture(uT,v-uPx*vec2(0,1)).rgb)*2.;
 c+=texture(uT,v+uPx).rgb+texture(uT,v-uPx).rgb+texture(uT,v+uPx*vec2(1,-1)).rgb+texture(uT,v+uPx*vec2(-1,1)).rgb; o=vec4(c/16.*uK,1.); }`;

const POST_FS = HEAD + `
in vec2 v; out vec4 o; uniform sampler2D uS,uBl; uniform vec2 uRes,uOut,uSub; uniform float uTime,uAb,uGl,uSlow,uHurt,uFlow,uCrt,uFade; uniform vec3 uFlash; uniform vec4 uWaves[8],uHoles[4]; uniform int uWaveN,uHoleN;
vec3 soft(vec3 c,float lo,float room){ float m=max(c.r,max(c.g,c.b)); return m>lo?c*((lo+room*(1.-exp((lo-m)/room)))/m):c; }
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 sharp(vec2 p){ float sc=max(1.,uOut.y/uRes.y); vec2 t=floor(p),c=fract(p)-.5; float r=.5-.5/sc; return (t+(c-clamp(c,-r,r))*sc+.5)/uRes; }
vec3 scene(vec2 p){ vec2 q=clamp(p,vec2(1.),uRes-1.); return texture(uS,sharp(q)).rgb; }
void main(){ vec2 vis=uRes-2.; vec2 p=v*vis+1.; p+=vec2(uSub.x,-uSub.y); vec2 n=v-.5;
 for(int i=0;i<uWaveN;i++){ vec2 d=p-uWaves[i].xy; float l=length(d)+.001; float x=(l-uWaves[i].z)/11.; p-=d/l*exp(-x*x)*uWaves[i].w; }
 for(int i=0;i<uHoleN;i++){ vec2 d=p-uHoles[i].xy; float l=length(d)+.001; float k=uHoles[i].w*exp(-l*l/(uHoles[i].z*uHoles[i].z)); float a=k*1.4; p=uHoles[i].xy+mat2(cos(a),-sin(a),sin(a),cos(a))*d*(1.+k*.8); }
 if(uGl>.01){ float b=floor(v.y*28.); float r=h(vec2(b,floor(uTime*22.))); p.x+=step(1.-uGl*.55,r)*(h(vec2(b,floor(uTime*31.)))-.5)*46.*uGl; }
 vec2 ab=n*(uAb*5.+.35); vec3 c=vec3(scene(p+ab).r,scene(p).g,scene(p-ab).b);
 vec2 bu=p/uRes; vec3 bl=vec3(texture(uBl,bu+ab*1.5/uRes).r,texture(uBl,bu).g,texture(uBl,bu-ab*1.5/uRes).b); c+=bl*(.85+.25*uFlow);
 float g=dot(c,vec3(.3,.59,.11)); c=mix(c,mix(vec3(g),c,.45)*vec3(.62,.95,1.35),uSlow*.75); c+=uFlash;
 c=soft(c,1.5,1.1); c=1.-exp(-c*1.35); c=pow(c,vec3(.94)); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.12);
 float vg=dot(n,n); c*=1.-vg*(.95+uSlow*.8); c+=vec3(.9,.02,.12)*uHurt*smoothstep(.10,.5,vg);
 float sl=.5+.5*cos(v.y*vis.y*6.28318); c*=1.-uCrt*.13*(1.-sl); c+=(h(v*uOut*.5+fract(uTime)*91.)-.5)*.022;
 o=vec4(c*uFade,1.); }`;

type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }

/** Distanzfeld-Punkte pro Kachel und Richtung */
const SDF = 4;
/** Abstand jedes Punktes zur nächsten Wand in Pixeln, 0..64 auf 0..255 abgebildet. Wird einmal pro Raum berechnet. */
function distanceField(occ: Uint8Array, tw: number, th: number): Uint8Array {
  const w = tw * SDF, h = th * SDF, out = new Uint8Array(w * h * 4), step = 16 / SDF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = (x + 0.5) * step, py = (y + 0.5) * step, cx = px >> 4, cy = py >> 4; let best = 64 * 64;
    for (let r = 0; r <= 4 && best > Math.max(0, r * 16 - 16) ** 2; r++) for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) {
      if (Math.max(Math.abs(i - cx), Math.abs(j - cy)) !== r || (i >= 0 && j >= 0 && i < tw && j < th && !occ[j * tw + i])) continue;
      const dx = Math.max(i * 16 - px, 0, px - i * 16 - 16), dy = Math.max(j * 16 - py, 0, py - j * 16 - 16), d = dx * dx + dy * dy; if (d < best) best = d;
    }
    out[(y * w + x) * 4] = Math.min(255, Math.sqrt(best) * 4);
  }
  return out;
}

export class Renderer {
  gl: WebGL2RenderingContext;
  /** sichtbare Breite in Pixel-Art-Pixeln */
  viewW = 640;
  camX = 0; camY = 0;
  time = 0; beat = 0;
  accentA: RGB = [0.1, 0.9, 1]; accentB: RGB = [1, 0.1, 0.6];
  ambient: RGB = [0.16, 0.17, 0.3];
  waves: { x: number; y: number; r: number; s: number }[] = [];
  holes: { x: number; y: number; r: number; s: number }[] = [];
  post: Post = { aberration: 0, glitch: 0, slow: 0, flash: [0, 0, 0], hurt: 0, flow: 0, crt: 1, fade: 1 };
  private inst = new Float32Array(MAX * STRIDE); private n = 0;
  private ww = new Float32Array(32); private ws = new Float32Array(32); private hs = new Float32Array(16);
  private linst = new Float32Array(LMAX * LSTRIDE); private ln = 0;
  private progs: Record<'sprite' | 'part' | 'light' | 'room' | 'down' | 'up' | 'post', Prog>;
  private partBufs: { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; of: ParticleRing | null; sent: number }[] = []; private ring: ParticleRing | null = null; private uvPx!: UV; private uvSmoke!: UV; private split = 0;
  // Drei Puffersätze im Wechsel: die CPU schreibt nie in einen, den die Grafikkarte gerade liest
  private spriteBufs: [WebGLVertexArrayObject, WebGLBuffer][]; private lightBufs: [WebGLVertexArrayObject, WebGLBuffer][]; private turn = 0;
  private vao: WebGLVertexArrayObject; private vbo: WebGLBuffer;
  private lvao: WebGLVertexArrayObject; private lvbo: WebGLBuffer; private evao: WebGLVertexArrayObject;
  private atlas!: WebGLTexture; private room!: WebGLTexture; private occ!: WebGLTexture;
  private roomW = 16; private roomH = 16;
  private scene!: Target; private light!: Target; private mips: Target[] = [];
  canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 wird von diesem Browser nicht unterstützt.');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('Die Grafikkarte unterstützt keine HDR-Texturen.');
    this.progs = {
      sprite: this.prog(SPRITE_VS, SPRITE_FS), part: this.prog(PART_VS, SPRITE_FS), light: this.prog(LIGHT_VS, LIGHT_FS), room: this.prog(FS_TRI, ROOM_FS),
      down: this.prog(FS_TRI, DOWN_FS), up: this.prog(FS_TRI, UP_FS), post: this.prog(FS_TRI, POST_FS),
    };
    this.evao = gl.createVertexArray()!;
    this.spriteBufs = [0, 1, 2].map(() => this.instanced(this.inst, 4, STRIDE)); this.lightBufs = [0, 1, 2].map(() => this.instanced(this.linst, 2, LSTRIDE));
    [this.vao, this.vbo] = this.spriteBufs[0]; [this.lvao, this.lvbo] = this.lightBufs[0];
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  private prog(vs: string, fs: string): Prog {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u: Prog['u'] = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  private instanced(data: Float32Array, attrs: number, stride: number): [WebGLVertexArrayObject, WebGLBuffer] {
    const gl = this.gl, vao = gl.createVertexArray()!, b = gl.createBuffer()!;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, stride * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return [vao, b];
  }
  private target(w: number, h: number, linear: boolean): Target {
    const gl = this.gl, tex = gl.createTexture()!, fbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    this.params(linear);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  private params(linear: boolean) {
    const gl = this.gl, f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  resize() {
    const gl = this.gl, aspect = Math.max(1.2, Math.min(2.4, innerWidth / Math.max(1, innerHeight)));
    const outH = Math.min(1440, Math.round(innerHeight * devicePixelRatio));
    this.canvas.height = Math.max(VIEW_H, outH); this.canvas.width = Math.round((this.canvas.height * innerWidth) / Math.max(1, innerHeight));
    this.viewW = Math.round((VIEW_H * aspect) / 2) * 2;
    for (const t of [this.scene, this.light, ...this.mips]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    // 1 px Rand rundum, damit die Kamera sich weich (subpixelgenau) bewegen kann
    const w = this.viewW + 2, h = VIEW_H + 2;
    this.scene = this.target(w, h, true);
    this.light = this.target(w >> 1, h >> 1, true);
    this.mips = [];
    for (let i = 1; i <= 5; i++) this.mips.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i), true));
  }
  private upload(data: Uint8Array, w: number, h: number, linear = false): WebGLTexture {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    this.params(linear);
    return t;
  }
  setAtlas(data: Uint8Array, size: number) { this.atlas = this.upload(data, size, size); }
  setRoom(px: Uint8Array, w: number, h: number, occ: Uint8Array, tw: number, th: number) {
    const gl = this.gl;
    if (this.room) { gl.deleteTexture(this.room); gl.deleteTexture(this.occ); }
    this.room = this.upload(px, w, h); this.roomW = w; this.roomH = h;
    this.occ = this.upload(distanceField(occ, tw, th), tw * SDF, th * SDF, true);
  }

  // ------------------------------------------------------------ Sammeln
  begin() { this.n = 0; this.ln = 0; this.ring = null; this.split = 0; }
  /** Reiht alle lebenden Partikel an dieser Stelle der Zeichenreihenfolge ein */
  particles(r: ParticleRing, px: UV, smoke: UV) { this.ring = r; this.uvPx = px; this.uvSmoke = smoke; this.split = this.n; }
  private drawParticles(W: number, H: number) {
    const gl = this.gl, r = this.ring!, stride = r.parts.length / PARTS;
    if (!this.partBufs.length) this.partBufs = [0, 1, 2].map(() => { const [vao, vbo] = this.instanced(r.parts, 4, stride); return { vao, vbo, of: null, sent: 0 }; });
    if (r.clock >= r.lastDeath) return;
    const b = this.partBufs[this.turn]; if (b.of !== r) { b.of = r; b.sent = 0; }
    if (b.sent < r.total) { // nur hochladen, was dieser Puffer noch nicht kennt, am Ringende in zwei Stücken
      gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo); const n = Math.min(PARTS, r.total - b.sent), from = (r.head - n + PARTS) % PARTS, a = Math.min(n, PARTS - from);
      gl.bufferSubData(gl.ARRAY_BUFFER, from * stride * 4, r.parts, from * stride, a * stride); if (n > a) gl.bufferSubData(gl.ARRAY_BUFFER, 0, r.parts, 0, (n - a) * stride); b.sent = r.total;
    }
    const pr = this.useSprites(this.progs.part, W, H), { uvPx: p, uvSmoke: s } = this; gl.uniform1f(pr.u.uNow, r.clock); gl.uniform4f(pr.u.uPx, p.u0, p.v0, p.u1, p.v1); gl.uniform4f(pr.u.uSmoke, s.u0, s.v0, s.u1, s.v1);
    gl.bindVertexArray(b.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, r.used);
  }
  private useSprites(pr: Prog, W: number, H: number): Prog {
    const gl = this.gl; gl.useProgram(pr.p); this.bind(0, this.atlas, pr.u.uAtlas); this.bind(1, this.light.tex, pr.u.uLight); this.bind(2, this.room, pr.u.uRoom);
    gl.uniform2f(pr.u.uCam, this.camX, this.camY); gl.uniform2f(pr.u.uRes, W, H); gl.uniform2f(pr.u.uRoomPx, this.roomW, this.roomH); return pr;
  }
  /** Instanzen ab `from`: verschiebt nur die Attribut-Zeiger */
  private drawInstances(from: number, n: number) {
    if (n <= 0) return; const gl = this.gl; gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, from * STRIDE * 4 + i * 16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  /** Zentrum x/y, Größe w/h in Weltpixeln */
  quad(uv: UV, x: number, y: number, w: number, h: number, rot: number, c: RGB, a: number, mode: number, flash = 0) { this.raw(uv, x, y, w, h, rot, c[0], c[1], c[2], a, mode, flash); }
  /** wie quad, aber ohne Farb-Objekt: für die Massen an Partikeln */
  raw(uv: UV, x: number, y: number, w: number, h: number, rot: number, r0: number, g0: number, b0: number, a: number, mode: number, flash = 0) {
    if (this.n >= MAX) return;
    const r = Math.abs(w) + Math.abs(h);
    if (x + r < this.camX || y + r < this.camY || x - r > this.camX + this.viewW + 2 || y - r > this.camY + VIEW_H + 2) return;
    const d = this.inst; let i = this.n++ * STRIDE;
    d[i++] = x; d[i++] = y; d[i++] = w; d[i++] = h; d[i++] = rot; d[i++] = mode; d[i++] = flash; d[i++] = 0;
    d[i++] = uv.u0; d[i++] = uv.v0; d[i++] = uv.u1; d[i++] = uv.v1; d[i++] = r0; d[i++] = g0; d[i++] = b0; d[i] = a;
  }
  addLight(x: number, y: number, r: number, c: RGB, k: number, shadow = false) {
    if (this.ln >= LMAX || x + r < this.camX || y + r < this.camY || x - r > this.camX + this.viewW || y - r > this.camY + VIEW_H) return;
    const d = this.linst; let i = this.ln++ * LSTRIDE;
    d[i++] = x; d[i++] = y; d[i++] = r; d[i++] = shadow ? 1 : 0; d[i++] = c[0] * k; d[i++] = c[1] * k; d[i++] = c[2] * k; d[i] = 1;
  }

  // ------------------------------------------------------------ Zeichnen
  private tri(t: Target | null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
    gl.bindVertexArray(this.evao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  private bind(unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit);
  }
  end(subX: number, subY: number) {
    const gl = this.gl, W = this.viewW + 2, H = VIEW_H + 2, P = this.progs, post = this.post;
    this.turn = (this.turn + 1) % 3; [this.vao, this.vbo] = this.spriteBufs[this.turn]; [this.lvao, this.lvbo] = this.lightBufs[this.turn];
    // 1) Licht
    let pr = P.light; gl.useProgram(pr.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.light.fbo); gl.viewport(0, 0, this.light.w, this.light.h);
    gl.clearColor(this.ambient[0], this.ambient[1], this.ambient[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(pr.u.uCam, this.camX, this.camY); gl.uniform2f(pr.u.uRes, W, H); gl.uniform2f(pr.u.uRoomPx, this.roomW, this.roomH);
    this.bind(0, this.occ, pr.u.uOcc);
    gl.bindVertexArray(this.lvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.lvbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.linst, 0, this.ln * LSTRIDE);
    if (this.ln) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ln);
    // 2) Raum
    gl.disable(gl.BLEND);
    const { ww, ws, hs } = this, wn = Math.min(8, this.waves.length), hn = Math.min(4, this.holes.length);
    const put = (a: Float32Array, i: number, x: number, y: number, r: number, s: number) => { a[i * 4] = x; a[i * 4 + 1] = y; a[i * 4 + 2] = r; a[i * 4 + 3] = s; };
    for (let i = 0; i < wn; i++) { const w = this.waves[this.waves.length - wn + i]; put(ww, i, w.x, w.y, w.r, w.s); put(ws, i, w.x - this.camX, H - (w.y - this.camY), w.r, w.s); }
    for (let i = 0; i < hn; i++) { const w = this.holes[this.holes.length - hn + i]; put(hs, i, w.x - this.camX, H - (w.y - this.camY), w.r, w.s); }
    pr = P.room; gl.useProgram(pr.p);
    this.bind(0, this.room, pr.u.uRoom); this.bind(1, this.light.tex, pr.u.uLight);
    gl.uniform2f(pr.u.uCam, this.camX, this.camY); gl.uniform2f(pr.u.uRes, W, H); gl.uniform2f(pr.u.uRoomPx, this.roomW, this.roomH);
    gl.uniform1f(pr.u.uTime, this.time); gl.uniform1f(pr.u.uBeat, this.beat); gl.uniform1f(pr.u.uFlow, post.flow);
    gl.uniform3fv(pr.u.uA, this.accentA as unknown as number[]); gl.uniform3fv(pr.u.uB, this.accentB as unknown as number[]); gl.uniform4fv(pr.u.uWaves, ww); gl.uniform1i(pr.u.uWaveN, wn);
    this.tri(this.scene);
    // 3) Sprites
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.useSprites(P.sprite, W, H);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.inst, 0, this.n * STRIDE);
    if (this.ring) { this.drawInstances(0, this.split); this.drawParticles(W, H); this.useSprites(P.sprite, W, H); this.drawInstances(this.split, this.n - this.split); } else this.drawInstances(0, this.n);
    // 4) Bloom
    gl.disable(gl.BLEND); pr = P.down; gl.useProgram(pr.p);
    let src = this.scene;
    this.mips.forEach((m, i) => { this.bind(0, src.tex, pr.u.uT); gl.uniform2f(pr.u.uPx, 1 / src.w, 1 / src.h); gl.uniform1f(pr.u.uFirst, i === 0 ? 1 : 0); this.tri(m); src = m; });
    pr = P.up; gl.useProgram(pr.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.mips.length - 1; i > 0; i--) { const s = this.mips[i]; this.bind(0, s.tex, pr.u.uT); gl.uniform2f(pr.u.uPx, 1 / s.w, 1 / s.h); gl.uniform1f(pr.u.uK, 0.75); this.tri(this.mips[i - 1]); }
    // 5) Post
    gl.disable(gl.BLEND); pr = P.post; gl.useProgram(pr.p);
    this.bind(0, this.scene.tex, pr.u.uS); this.bind(1, this.mips[0].tex, pr.u.uBl);
    gl.uniform2f(pr.u.uRes, W, H); gl.uniform2f(pr.u.uOut, this.canvas.width, this.canvas.height); gl.uniform2f(pr.u.uSub, subX, subY);
    gl.uniform1f(pr.u.uTime, this.time % 100); gl.uniform1f(pr.u.uAb, post.aberration); gl.uniform1f(pr.u.uGl, post.glitch); gl.uniform1f(pr.u.uSlow, post.slow);
    gl.uniform1f(pr.u.uHurt, post.hurt); gl.uniform1f(pr.u.uFlow, post.flow); gl.uniform1f(pr.u.uCrt, post.crt); gl.uniform1f(pr.u.uFade, post.fade);
    gl.uniform3fv(pr.u.uFlash, post.flash as unknown as number[]); gl.uniform4fv(pr.u.uWaves, ws); gl.uniform4fv(pr.u.uHoles, hs); gl.uniform1i(pr.u.uWaveN, wn); gl.uniform1i(pr.u.uHoleN, hn);
    this.tri(null);
  }
  get spriteCount() { return this.n; }
}
