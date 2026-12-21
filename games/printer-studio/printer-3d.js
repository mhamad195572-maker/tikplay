(function(root){
"use strict";
const VERT = `attribute vec3 aPosition;attribute vec3 aNormal;attribute vec2 aUv;uniform mat4 uMvp;uniform mat4 uModel;varying vec3 vNormal;varying vec2 vUv;varying vec3 vWorld;void main(){vec4 world=uModel*vec4(aPosition,1.0);vWorld=world.xyz;vNormal=normalize(mat3(uModel)*aNormal);vUv=aUv;gl_Position=uMvp*vec4(aPosition,1.0);}`;
const FRAG = `precision mediump float;uniform vec3 uColor;uniform float uMetal;uniform float uAlpha;uniform sampler2D uTex;uniform float uUseTex;uniform vec3 uLight;varying vec3 vNormal;varying vec2 vUv;varying vec3 vWorld;void main(){vec3 n=normalize(vNormal);vec3 l=normalize(uLight-vWorld);float d=max(dot(n,l),0.0);float spec=pow(max(dot(reflect(-l,n),normalize(vec3(0.0,2.0,7.0)-vWorld)),0.0),mix(12.0,72.0,uMetal));vec3 base=uColor;if(uUseTex>0.5)base*=texture2D(uTex,vUv).rgb;vec3 col=base*(0.24+d*0.76)+vec3(spec)*(0.12+uMetal*0.5);gl_FragColor=vec4(col,uAlpha);}`;
function mat(){return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])}
function mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o}
function tr(x,y,z){const m=mat();m[12]=x;m[13]=y;m[14]=z;return m}
function sc(x,y,z){const m=mat();m[0]=x;m[5]=y;m[10]=z;return m}
function rx(a){const m=mat(),c=Math.cos(a),s=Math.sin(a);m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m}
function rz(a){const m=mat(),c=Math.cos(a),s=Math.sin(a);m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m}
function persp(fov,aspect,n,f){const t=1/Math.tan(fov/2),m=new Float32Array(16);m[0]=t/aspect;m[5]=t;m[10]=(f+n)/(n-f);m[11]=-1;m[14]=2*f*n/(n-f);return m}
function look(eye,at){let z=norm(sub(eye,at)),x=norm(cross([0,1,0],z)),y=cross(z,x),m=mat();m[0]=x[0];m[1]=y[0];m[2]=z[0];m[4]=x[1];m[5]=y[1];m[6]=z[1];m[8]=x[2];m[9]=y[2];m[10]=z[2];m[12]=-dot(x,eye);m[13]=-dot(y,eye);m[14]=-dot(z,eye);return m}
function sub(a,b){return a.map((v,i)=>v-b[i])}function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0)}function cross(a,b){return[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}function norm(a){let d=Math.hypot(...a)||1;return a.map(v=>v/d)}
function mesh(gl,verts,inds){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.STATIC_DRAW);const e=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(inds),gl.STATIC_DRAW);return{b,e,count:inds.length}}
function box(gl){const v=[],ix=[];const faces=[[[0,0,1],[[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]],[[0,0,-1],[[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]]],[[1,0,0],[[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]]],[[-1,0,0],[[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]]],[[0,1,0],[[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]]],[[0,-1,0],[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]]]];faces.forEach((f,j)=>{f[1].forEach((p,k)=>v.push(...p,...f[0],k===0||k===3?0:1,k<2?0:1));let q=j*4;ix.push(q,q+1,q+2,q,q+2,q+3)});return mesh(gl,v,ix)}
function cylinder(gl,segments){const v=[],ix=[];for(let i=0;i<=segments;i++){let a=i/segments*Math.PI*2,x=Math.cos(a)*.5,z=Math.sin(a)*.5;v.push(x,-.5,z,x,0,z,i/segments,0,x,.5,z,x,0,z,i/segments,1)}for(let i=0;i<segments;i++){let q=i*2;ix.push(q,q+1,q+3,q,q+3,q+2)}return mesh(gl,v,ix)}
function plane(gl){return mesh(gl,[-.5,-.5,0,0,0,0,0,.5,-.5,0,0,0,1,0,.5,.5,0,0,0,1,1,-.5,.5,0,0,0,0,1],[0,1,2,0,2,3])}
function textureCard(){const c=document.createElement("canvas");c.width=512;c.height=720;return c}
function Printer(canvas){this.canvas=canvas;this.gl=canvas.getContext("webgl",{alpha:false,antialias:true,powerPreference:"high-performance"});if(!this.gl)throw Error("WebGL is unavailable");const gl=this.gl;const sh=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,VERT));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));this.p=p;this.loc={pos:gl.getAttribLocation(p,"aPosition"),normal:gl.getAttribLocation(p,"aNormal"),uv:gl.getAttribLocation(p,"aUv"),mvp:gl.getUniformLocation(p,"uMvp"),model:gl.getUniformLocation(p,"uModel"),color:gl.getUniformLocation(p,"uColor"),metal:gl.getUniformLocation(p,"uMetal"),alpha:gl.getUniformLocation(p,"uAlpha"),tex:gl.getUniformLocation(p,"uTex"),use:gl.getUniformLocation(p,"uUseTex"),light:gl.getUniformLocation(p,"uLight")};this.box=box(gl);this.cyl=cylinder(gl,48);this.plane=plane(gl);this.card=textureCard();this.tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);this.drawCard({name:"GutPlay supporter",gift:"Rose",vip:true});this.phase="idle";this.elapsed=0;this.lastKey="";this.resize()}
Printer.prototype.resize=function(){const d=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.floor(innerWidth*d)),h=Math.max(1,Math.floor(innerHeight*d));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}this.gl.viewport(0,0,w,h)};
Printer.prototype.drawCard=function(data){const c=this.card,x=c.getContext("2d");x.clearRect(0,0,512,720);const g=x.createLinearGradient(0,0,512,720);g.addColorStop(0,"#080b19");g.addColorStop(.5,"#20102e");g.addColorStop(1,"#050812");x.fillStyle=g;x.fillRect(0,0,512,720);x.strokeStyle="#e8bd54";x.lineWidth=12;x.strokeRect(22,22,468,676);x.strokeStyle="#fff0b0";x.lineWidth=2;x.strokeRect(40,40,432,640);x.fillStyle="#e9c65e";x.font="bold 44px system-ui";x.textAlign="center";x.fillText(data.vip?"VIP THANK YOU":"THANK YOU",256,112);x.font="bold 30px system-ui";x.fillStyle="#fff";const name=String(data.name||"GutPlay Supporter").slice(0,24);x.fillText(name,256,590);x.font="26px system-ui";x.fillStyle="#f5d77b";x.fillText(String(data.gift||"Gift").slice(0,28),256,640);x.font="bold 70px serif";x.fillText("♛",256,230);if(data.photo&&data.photo.complete&&data.photo.naturalWidth){x.save();x.beginPath();x.arc(256,390,105,0,Math.PI*2);x.clip();const side=Math.min(data.photo.naturalWidth,data.photo.naturalHeight);x.drawImage(data.photo,(data.photo.naturalWidth-side)/2,(data.photo.naturalHeight-side)/2,side,side,151,285,210,210);x.restore()}else{x.beginPath();x.arc(256,390,105,0,Math.PI*2);x.fillStyle="#222b43";x.fill();x.fillStyle="#fff";x.font="bold 72px system-ui";x.textAlign="center";x.fillText("TP",256,415)}x.beginPath();x.arc(256,390,116,0,Math.PI*2);x.strokeStyle="#e7c55e";x.lineWidth=8;x.stroke();const gl=this.gl;gl.bindTexture(gl.TEXTURE_2D,this.tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c)};
Printer.prototype.draw=function(m,model,color,metal,alpha,tex){const gl=this.gl,l=this.loc,view=this.view,proj=this.proj,mvp=mul(mul(proj,view),model);gl.bindBuffer(gl.ARRAY_BUFFER,m.b);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.e);gl.enableVertexAttribArray(l.pos);gl.vertexAttribPointer(l.pos,3,gl.FLOAT,false,32,0);gl.enableVertexAttribArray(l.normal);gl.vertexAttribPointer(l.normal,3,gl.FLOAT,false,32,12);gl.enableVertexAttribArray(l.uv);gl.vertexAttribPointer(l.uv,2,gl.FLOAT,false,32,24);gl.uniformMatrix4fv(l.mvp,false,mvp);gl.uniformMatrix4fv(l.model,false,model);gl.uniform3fv(l.color,color);gl.uniform1f(l.metal,metal||0);gl.uniform1f(l.alpha,alpha==null?1:alpha);gl.uniform1f(l.use,tex?1:0);gl.uniform1i(l.tex,0);if(tex){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tex)}gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0)};
Printer.prototype.part=function(mesh,x,y,z,sx,sy,sz,color,metal,alpha,rot){let m=mul(tr(x,y,z),rot||mat());m=mul(m,sc(sx,sy,sz));this.draw(mesh,m,color,metal,alpha,false)};
Printer.prototype.render=function(state){const gl=this.gl;this.resize();gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(.018,.008,.035,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.p);gl.uniform3f(this.loc.light,-4,8,7);const aspect=this.canvas.width/this.canvas.height;this.proj=persp(43*Math.PI/180,aspect,.1,80);this.view=look([0,4.1,10.6],[0,2.5,0]);const B=this.box,C=this.cyl,P=this.plane;
const glow=(x,y,z,sx,sy,sz,col)=>this.part(B,x,y,z,sx,sy,sz,col,0,1);
glow(0,3.0,-2.1,8,9,.1,[.045,.012,.085]);for(let i=-3;i<=3;i++)this.part(C,i*.48,3.7,-1.96,.025,7,.025,[.28,.05,.42],.35,1,rz(Math.PI/2));
this.part(B,0,.08,0,3.5,.16,2.8,[.025,.035,.055],.65);
this.part(B,0,.28,0,3.35,.35,2.65,[.07,.09,.13],.8);
this.part(B,0,.57,.05,3.15,.28,2.4,[.12,.15,.2],.85);
this.part(B,0,.76,.55,2.85,.1,1.1,[.24,.27,.32],.8);
this.part(B,0,1.0,.95,2.55,.18,.7,[.06,.08,.12],.8);
this.part(B,0,1.48,.95,2.7,.78,.72,[.09,.12,.17],.8);
this.part(B,0,1.88,.95,2.8,.12,.76,[.2,.23,.29],.9);
this.part(B,0,2.12,.95,2.62,.35,.7,[.08,.1,.15],.9);
this.part(C,0,3.05,.05,2.05,.85,.85,[.05,.055,.07],.85,1,rz(Math.PI/2));
this.part(C,-1.08,3.05,.05,.13,.95,.95,[.12,.13,.17],.8,1,rz(Math.PI/2));
this.part(C,1.08,3.05,.05,.13,.95,.95,[.12,.13,.17],.8,1,rz(Math.PI/2));
this.part(C,0,3.05,.57,2.7,.11,.11,[.72,.8,.9],.95,1,rz(Math.PI/2));
this.part(C,0,2.74,.57,2.7,.07,.07,[.18,.23,.29],.95,1,rz(Math.PI/2));
const phase=state.phase||"idle",t=state.elapsed||0,progress=phase==="print"?Math.min(1,t/Math.max(.5,4/(state.speed||1.5))):phase==="cut"?1:phase==="feed"||phase==="tip"||phase==="land"?1:0;
const headX=phase==="print"?Math.sin(progress*Math.PI*8)*.9:phase==="cut"?-.95+Math.min(1,t/.55)*1.9:0;
this.part(B,headX,2.77,.67,.5,.35,.48,[.08,.1,.15],.8);
this.part(B,headX,2.56,.86,.34,.12,.16,[.02,.03,.04],.8);
this.part(C,headX,2.49,.86,.32,.045,.045,[.1,.95,1],.8,1,rz(Math.PI/2));
this.part(C,0,2.78,.7,2.9,.055,.055,[.75,.8,.88],.95,1,rz(Math.PI/2));
this.part(C,0,2.66,.7,2.9,.035,.035,[.18,.22,.28],.95,1,rz(Math.PI/2));
const paperLen=phase==="print"?1.2+progress*.95:phase==="cut"?2.15:phase==="feed"?2.15+Math.min(1,t/.35)*.45:phase==="tip"||phase==="land"?2.6:1.15;
this.part(P,0,2.18-paperLen*.36,.84,1.72,paperLen,.012,[.93,.92,.9],.08);
this.part(B,0,1.18,.82,1.7,.055,.12,[.08,.1,.13],.7);
if(phase!=="idle"||state.card){const cardY=phase==="tip"?1.15-Math.min(1,t/.85)*.45:phase==="land"?.68:phase==="feed"?1.2:1.65;let m=mul(tr(0,cardY,1.22),sc(1.05,1.48,.018));this.draw(P,m,[1,1,1],.05,1,true)}
this.part(B,-1.05,.72,1.0,.16,.28,.16,[.03,.04,.05],.8);
this.part(B,1.05,.72,1.0,.16,.28,.16,[.03,.04,.05],.8);
this.part(B,0,.35,1.2,2.5,.06,.06,[.75,.9,1],.9);
this.part(B,0,.35,2.0,2.5,.05,.05,[.75,.9,1],.9);
this.part(B,-1.22,.55,1.6,.06,.5,.9,[.45,.75,.9],.45,.22);
this.part(B,1.22,.55,1.6,.06,.5,.9,[.45,.75,.9],.45,.22);
this.part(B,0,.82,1.98,2.55,.05,.05,[.55,.85,.95],.6,.45);
this.part(B,0,.05,1.6,2.5,.05,.05,[.5,.9,1],.7,.8);
};
root.TikPlayPrinter3D=Printer;
})(window);
