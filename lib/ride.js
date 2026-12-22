// Moajip's original reward train artwork. Coordinates in a 1200 × 960 view box.
// Every instance owns its drawing context, timeline and selected reward.
export function composeScene(canvas, story) {
 const main=canvas.getContext('2d',{alpha:false});if(!main)throw new Error('Canvas unavailable');
 let c=main;
 const {title,partner,member,task,stage='goal',memberAvatar='squirrel',partnerAvatar='rabbit'}=story;
 const cost=Math.max(story.cost||1,1);
 const earned=stage==='goal'?Math.max(0,story.earned||0):0;
 const startBalance=stage==='goal'?Math.max(0,story.before??(cost-(earned||cost))):0;
 const displayName=(s,l=11)=>Array.from(s).length>l?Array.from(s).slice(0,l-1).join('')+'…':s;
 const destination=/영화|극장|시네마/.test(title)?'영화관':/놀이공원|랜드|관람차|놀이동산/.test(title)?'놀이공원':/바다|바닷|해수욕|해변|물놀이|수영/.test(title)?'바닷가':/소풍|피크닉|공원|캠핑|여행|산책|야외/.test(title)?'숲속':/아이스|간식|카페|케이크|빵|피자|치킨|먹기|맛집|과자/.test(title)?'간식 가게':'선물역';
 const compact=(n)=>n.toLocaleString('ko-KR');
 const startride=stage==='preview'?'기차 미리 보기':task&&stage==='goal'?displayName(task,11)+' 완료!':stage==='arrival'?'함께한 약속을 지켰어!':stage==='departure'?'도토리를 실어요!':'목표를 이뤘어요!';
 const caption=stage==='preview'?'함께 떠나 볼까요?':stage==='departure'?displayName(partner,6)+'에게 전하러 가요!':stage==='goal'?displayName(member,5)+', 정말 잘했어!':'함께해서 더 좋았어!';
 const stamp=stage==='preview'?'미리 보기':stage==='goal'?'목표 달성!':stage==='departure'?'부탁을 전했어!':destination+' 도착!';
const W=1200,H=960,PI=Math.PI,TAU=PI*2,{sin,cos,abs,pow,min,max,sqrt,exp}=Math;
const sat=x=>min(1,max(x,0)),frac=x=>x-Math.floor(x),mix=(a,b,s)=>a+(b-a)*s,fold=(x,m)=>((x%m)+m)%m;
function S(a,b,t){let s=sat((t-a)/(b-a));return s*s*(3-2*s)}
function bump(t,v,l){return exp(-(((t-v)/l)**2))}
function seed(v){return ()=>((v=Math.imul(1664525,v)+1013904223>>>0)/4294967296)}
function at(x=0,y=0,s=1,a=0,ys=s){c.save();c.translate(x,y);if(a)c.rotate(a);c.scale(s,ys)}
function end(){c.restore()}
function al(v){c.globalAlpha*=sat(v)}
function grad(g,cs){cs.forEach((col,i)=>Array.isArray(col)?g.addColorStop(col[0],col[1]):g.addColorStop(i/(cs.length-1),col));return g}
function Y(a,b,...cs){return grad(c.createLinearGradient(0,a,0,b),cs)}
function X(a,b,...cs){return grad(c.createLinearGradient(a,0,b,0),cs)}
function G(x,y,r,...cs){return grad(c.createRadialGradient(x,y,0,x,y,r),cs)}
function fill(col,edge,w,p){if(col){c.fillStyle=col;p?c.fill(p):c.fill()}if(edge&&w){c.lineWidth=w;c.lineCap=c.lineJoin="round";c.strokeStyle=edge;p?c.stroke(p):c.stroke()}}
function E(x,y,rx,ry,col,rot=0,stroke,w){c.beginPath();c.ellipse(x,y,Math.max(rx,.01),Math.max(ry,.01),rot,0,TAU);fill(col,stroke,w)}
function D(x,y,r,col,edge,w){E(x,y,r,r,col,0,edge,w)}
function R(x,y,wd,ht,r,col,edge,w){c.beginPath();c.roundRect(x,y,wd,ht,r);fill(col,edge,w)}
function P(path,col,edge,w){let p=typeof path==='string'?new Path2D(path):path;fill(col,edge,w,p);return p}
function L(x1,y1,x2,y2,color,w){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);fill(0,color,w)}
function txt(str,x,y,size,col,weight=800,align='center',ls=-.04,rim=0){
 c.font=weight+' '+size+'px "Noto Sans CJK KR","Apple SD Gothic Neo",sans-serif'; c.letterSpacing=(size*ls)+'px';c.textAlign=align;c.textBaseline="middle";c.lineJoin='round';c.fillStyle=col;
 if(rim){c.strokeStyle=col;c.lineWidth=rim;c.strokeText(str,x,y-size*.054)}
 c.fillText(str,x,y-size*.054)
}
function sh(blur,dy=4,col='#68360a35',dx=0){c.shadowBlur=blur;c.shadowColor=col;c.shadowOffsetX=dx;c.shadowOffsetY=dy}
function clearSh(){c.shadowColor='transparent';c.shadowBlur=c.shadowOffsetY=c.shadowOffsetX=0}
function posshadow(x,y,rx,ry,d=.4){at(x,y,rx,0,ry);al(d);D(0,0,1,G(0,0,1,'#4e3219','#50290700'));end()}
function shine(x,y,r,a=0,col='#fff3a5'){at(x,y,r,a);P('M0 -1 Q.12 -.15 .84 0 Q.16 .11 0 1 Q-.1 .14 -.84 0 Q-.14 -.09 0 -1Z',col);end()}
function star(x,y,r,a=0){at(x,y,r,a);P('M0 -.91Q.09 -1 .19 -.8 L.38 -.39 L.87 -.3 Q1 -.27 .85 -.1L.54 .22 L.59 .72 Q.61 .88 .42 .8L0 .595 L-.42 .8 Q-.61 .88 -.59 .72L-.54 .22L-.85 -.10 Q-1 -.27 -.87 -.3L-.38 -.39L-.16 -.82Q-.09 -1 0 -.91Z',G(-.24,-.45,1.46,'#fffabc','#ffce43','#e98923'),'#fff3af',.044);end()}
function heart(x,y,r,a=0,col){at(x,y,r,a);P('M0 .89C-1.95 -.42 -.6 -1.42 0 -.61C.62 -1.42 1.97 -.42 0 .89Z',col||G(-.22,-.52,1.46,'#ffad7b','#fc5642','#d72d21'));if(!col)E(-.54,-.52,.18,.09,'#fff2caaa',-.68);end()}
function nut(x,y,s,a=0,leaf=false){at(x,y,s,a);
 P('M-24 -8 Q-29 12 -13 25 Q-3 30 0 34 Q5 30 13 27 Q27 18 24 -8Z',G(-10,4,37,'#ffd887','#ed9338','#b45116','#883911'));
 E(-13,8,4,8,'#ffe5a770',-.32);
 P('M-24 0 Q0 -7 24 0 L24 5Q0 -.5 -24 5Z','#88451548');
 P('M0 -19 Q-1 -32 4 -33',0,'#73401f',7);L(1,-30,4,-34,'#b47a39',4)
 if(leaf){P('M2 -28Q4 -43 25 -40 Q20 -24 2 -28',Y(-41,-27,'#bbd94d','#679444'));L(5,-29,18,-36,'#d7e984',1.6)}
 P('M-29 -3 C-29 -36 27 -36 29 -4Q29 2 24 2 Q0 -4 -24 2 Q-29 2 -29 -3Z',G(-12,-19,41,'#da9050','#a45422','#703415'));
 for(let i=-1;i<2;i++)P('M'+(i*12-5)+' -14 q4.5 8 9 0',0,'#6c340e77',2.4);
 E(-14,-19,5.5,2.1,'#fff6ba69',-.45);end()}
function brand(x,y,s){
 at(x,y,s);
 L(-54,-5,-54,-30,'#789a5d',3);E(-48,-29,8.6,4.6,'#80a968',-.72);E(-59,-30,7,4,'#a4bd6b',.76);
 R(-80,-8,40,31,5,Y(-10,23,'#ed652e','#ff9963'));
 P('M-83 -4 L-60 -23 L-37 -4',0,'#da5d32',8);P('M-83 -6 L-60 -25 L-37 -6',0,'#ff7850',8);
 D(-69,6,2.2,'#4f301b');D(-51,6,2.2,'#4f301b');P('M-64 10q4 6 8 0',0,'#663321',2.3);
 E(-73,12,3,2,'#ffe5a9');E(-46,12,3,2,'#ffe5a9');
 txt('모아집',25,0,39,'#393729',700,'center',-.02,.65);end();
}
function motion(t){let u=sat((t-3.45)/1.45),v=sat((t-7.3)/1.65),f=k=>k*k*k*(1-.5*k);
 return 1.45*f(u)+max(0,t-4.9)-max(0,t-7.30)+1.65*(v-f(v)) }
function vel(t){return S(3.45,4.9,t)-S(7.3,8.95,t)}
function fitted(str,x,y,size,width,clr,weight=700,rim=1){
 c.font=weight+' '+size+'px "Noto Sans CJK KR","Apple SD Gothic Neo",sans-serif';
 const scaled=min(size,width/Math.max(1,c.measureText(str).width)*size);
 txt(str,x,y,scaled,clr,weight,'center',-.018,rim)
}
// Batched acorn drops stay in sync with the ten notes of the music.
function cargo(t){
 const fraction=min(10,max(0,Math.floor((t-1.10+.0001)/.16)+1))/10;
 return Math.round(fraction*(earned||cost));
}
function friend(t,joy,v,id,bun){
 const [hi,mid,lo,dark]=({
   bear:['#f8c796','#d79154','#a95d2d','#8c452c'],
   koala:['#c3d1db','#a3b6c4','#7f8e9f','#667788'],
   chick:['#fffdb2','#ffd859','#f39d35','#d46a25'],
   panda:['#fffef8','#fff9e8','#ede0cb','#493e3c'],
   dog:['#ffefc7','#ffdfb1','#e7ad65','#965533'],
   fox:['#ffca8a','#e88c42','#d56a2c','#a54921'],
   cat:['#ffdeb4','#fcba6a','#cb762b','#a45122']
 })[id]||['#ffeac3','#ecad70','#db8846','#9b4b1e'];
 for (let i of [-1,1]){
   at(i*54,-47,i,.07*v*sin(t*6),1);
   if(id==='cat'||id==='fox') {
     P('M-34 0L9 -44Q15 -49 16 -40L16 19Z',mid);P('M-16 -4L9 -32L9 8Z','#ff9b81');
   }else if(id==='dog')E(13,26,28,50,dark,-.42);
   else if(id==='chick')E(-45,-19,7,21,mid,.36);
   else{D(0,0,id==='koala'?34:23,id==='panda'?dark:mid);if(id!=='panda')D(0,0,id==='koala'?23:13,dark)}
   end()
 }
 E(0,-1,77,65,G(-23,-49,121,hi,mid,lo));at(6,0);
 if(id==='panda')for(let i of [-1,1])E(i*30,5,17,21,'#6a5752',i*-.56);
 if(id!=='chick')E(0,23,29,23,'#fff5dbdd');
 if(id==='cat')for(let i of [-1,1])for(let j of [0,1])L(49*i,18+j*8,76*i,15+j*15,dark,2.5);
 muzzle(t,bun,joy);if(id==='chick')E(0,21,17,12,'#f1852a');
 if(id==='koala')E(0,8,9,12,'#433437');end()
}
function terminus(t){
 if(destination==='영화관'){drawCinema(c,t);return}
 at(230,245);
 if(destination==='놀이공원'){
   for (let i of [-1,1])L(0,-16,94*i,197,'#eb7941',19);
   D(0,-16,168,'#fffbee72','#f48051',11);
   at(0,-16,1,t*.32);
   for(let i=0;i<10;i++){c.rotate(TAU/10);L(0,0,0,-166,'#f2ad5a',8);
     at(0,-166,1,-t*.32-TAU/10*(i+1));R(-29,-12,58,54,15,['#f67560','#6cbb94','#f3bd58'][i%3]);R(-22,-3,44,22,7,'#fff6d4');end()}
   end();D(0,-16,48,'#ffe187');star(0,-16,36,.2);
 }else if(destination==='숲속'){
   tree(128,187,1.22,47,1);
   P('M-217 202L-73 -86Q-68 -98 -55 -94L84 -89Q92 -87 99 -71 L220 202Z',Y(-90,200,'#ffe190','#f08145'));
   P('M-215 202L-69 -91L67 202Z',Y(-88,204,'#ffd560','#ffb134'));
   P('M-169 202L-71 -45L25 202Z','#75472b');
   for(let j=0;j<7;j++){let x=65+j*14;D(x,15+16*sin(j/2),8,'#fffbd6')}
 }else if(destination==='바닷가'){
   E(0,127,220,85,Y(38,175,'#75d2ec','#37a4d4'));E(0,150,205,60,'#ffe89a');
   for(let j=0;j<5;j++)P('M'+(j*62-161)+' 77q20 13 40 0',0,'#fff9de',6);
   at(0,-20,1,.18);L(0,-99,0,189,'#875632',11);
   for(let i of [-1,1]){at(0,0,i,0,1);P('M0 -117Q165 -106 185 25Q140 4 96 28Q53 3 0 26Z','#f06742');P('M0 -117 Q80 -95 96 28Q52 0 0 26Z','#fff5ce');end()}end();
   D(112,108,40,'#f56a47');star(112,108,25)
 }else if(destination==='간식 가게'){
   R(-178,-32,356,228,19,Y(-40,198,'#fff0d4','#fbb36a'));
   P('M-63 -126H63L0 5Z','#de8943');
   for(let [x,y,col] of [[-38,-134,'#fff1bd'],[38,-134,'#a9dcb7'],[0,-179,'#ff9183']]){D(x,y,42,col);E(x-12,y-20,13,6,'#fffceb',-.4)}
   for(let i=0;i<11;i++)R(-196+i*35.5,-78,36,90,[3,3,18,18],i%2?'#fffce7':'#f2523b');
   R(-128,33,255,149,18,'#894e30');E(-50,129,38,32,'#e0b5a0');E(35,125,32,32,'#ffe7ab')
 }else{
   R(-164,-41,328,229,16,Y(-42,190,'#ff936e','#df4d36'));R(-182,-90,364,86,20,Y(-90,-5,'#ffb187','#f86c45'));
   R(-27,-85,54,274,8,'#ffdf77');for(let i of [-1,1])E(i*55,-126,74,34,0,-i*.5,'#ffc853',25);
   star(0,-91,43,.08)
 }
 R(-115,79,230,67,14,'#fff6dc','#e5a750',5);fitted(destination,0,111,38,208,'#853a20');
 for(let i of [-1,1])shine(174*i,-118,22+8*sin(t*5+i),-.1,'#ffe272');
 end()
}
function eye(x,y,t,happy,blinkTime){
 let blink=0;for(let tt of blinkTime)blink=max(blink,bump(t,tt,.062));
 if(happy){P('M'+(x-7)+' '+(y+2)+' q6.5 -13 14 0',0,'#4a281f',5);return}
 if(blink>.84){L(x-5,y,x+5,y,'#4a281f',3.8);return}
 at(x,y,1,0,1-.95*blink);E(0,0,5.8,7.9,'#4a281e');D(-1.6,-3,1.9,'#fffeeb');end()
}
function muzzle(t,bunny,joy){
 const bl=bunny?[.67,2.15,4.3,6.2,7.2,8.52,10.25]:[.38,1.75,3.97,5.93,7,8.22,9.99];
 for(let a of [-1,1]){E(47*a,18,16,11,G(a*47,16,16,'#ff977e','#ff9873cc','#ff8f7300'));eye(a*30,3,t,joy,bl)}
 if(joy||(!bunny&&t>3.35&&t<4.85)){P('M-12 17Q0 22 12 17C10 42 -10 42 -12 17Z','#703622');E(.8,29,6.5,4,'#fa8b82')}
 P('M0 13 C-1 21 -9 24 -15 16 M0 13 C2 22 10 23 15 16',0,'#4f2c20',3.9);
 P('M-6 10 C-5 6 5 6 6 10Q6.4 14 0 16Q-6 14 -6 10',bunny?'#854130':'#4b2a1f');
 E(-1.8,9.6,1.8,1,'#ffcfacbb')
}
function bunnyHead(t,joy,v){
 for(let i of [-1,1]){
 at(i*27,-44,1,i*.24-.15*v+.035*sin(t*7+i));
 E(0,-34,24,58,G(-9,-65,106,'#fffdf7','#fff2dd','#e6bf95'));
 E(0,-37,12.8,42,G(5,-16,65,'#ffb094','#ffc3a7','#f59981'));
 E(-8,-68,3.2,9,'#fff6e377',.15);end()}
 P('M0 -66 C51 -66 79 -23 77 10C76 49 41 62 0 62C-38 62 -75 44 -75 12C-75 -27 -50 -66 0 -66Z',G(-16,-32,97,'#fffef6','#fff4e1',[.76,'#ffe8ce'],'#ecbe91'));
 at(6,0);muzzle(t,true,joy);end();
}
function squirrelHead(t,joy,v){
 for(let a of [-1,1]){at(a*49,-49,1,a*.35-.07*v*sin(t*8));E(0,-2,21,27,Y(-30,26,'#ffc783','#d97523'));E(0,-2,13,18,Y(-20,16,'#994623','#fc9d5c'));end()}
 P('M0 -71C47 -71 76 -34 76 9Q86 38 42 55 C21 67 -35 65 -59 43Q-82 35 -77 5C-77 -37 -50 -73 0 -71',G(-18,-51,131,'#ffce83','#ed9442',[.83,'#dc6c22'],'#a84218'));
 for(let i of [-1,0,1]){at(i*19+5,-46,1,i*-.22);E(0,0,5.8,18,'#bd5b22');end()}
 for(let a of [-1,1]){
 at(a*67,-6,a,.2*a,1);P('M-8 0Q-5 -10 8 -12L9 -5Z M-6 7 L9 3L9 10Z','#b8552077');end()}
 P('M-64 19C-67 -6 -19 -14 5 9C34 -13 72 -6 73 18Q70 57 13 60Q-42 64 -64 19',Y(-1,60,'#fff0c8','#ffe2ae','#f8ca89'));
 at(8,0);muzzle(t,false,joy);end()
}
function cap(t){
 at(0,-58,1,-.09+.018*sin(8*t));
 P('M-62 14C-74 -35 -38 -53 -4 -53Q54 -53 62 12Z',G(-25,-40,83,'#729aa7','#365e6d','#224354'));
 P('M-55 -14 Q-23 -57 25 -42',0,'#a9d0ce75',3.6);
 R(-62,2,124,14,6,Y(2,15,'#ffc94f','#da8b1b'));E(22,15,63,9,Y(7,23,'#305265','#1a343c'),-.002);
 D(8,-12,18,'#ba7225');D(8,-14,17,G(1,-22,31,'#fff4a6','#f7bc39','#d47822'));nut(8,-14,.41,.17,false);end();
}
function paw(x,y,a,B){
 at(x,y,1,a);let color=B?G(-7,-8,32,'#fffef9','#ffe6c3','#e5ad81'):G(-7,-10,33,'#ffd393','#f5a24c','#c46129');
 E(0,0,19,20,color);E(-14,7,8,7,B?'#ffe8c7':'#ef9945',.4);
 P('M-1 -12q-4 3 -3 8M5 -10q-3 2 -3 7',0,B?'#dcac7f9a':'#b35e2d8a',1.8);end();
}
function rider(t,bun,v,j,offset){
 let up=S(2.48,2.88,t)*(1-S(4.33,4.76,t)),up2=S(8.9,9.33,t);
 let wave= (bun?max(up*.93,up2, S(5.13,5.5,t)*(1-S(6.3,6.75,t))):max(up,up2));
 let joy=(t>2.56&&t<3.77)||(t>9.13&&(t<10.21||t>10.79))|| (bun&&t>5.17&&t<6.32);
 let jump=(bump(t,bun?2.93:2.8,.19)+bump(t,bun?9.39:9.28,.16))*(-16);
 let nod=(bun?sin(3.45*t+.14):sin(t*4.07))*(.037+.014*v)+.092*(S(1.1,1.9,t)-S(2.24,2.8,t))+.10*S(9.74,10.2,t)*(bun?1:-1);
 let b=(bun?-19:-6)+sin(t*3.7+offset)*2+sin(t*13+offset)*3.2*v+jump;
 at(0,b);
 if(!bun&&memberAvatar==="squirrel"){
 at(-70,36,1,.08*sin(6*t));P('M31 56C-39 83 -106 4 -68 -54C-45 -93 6 -69 -5 -31C-17 -2 -46 -28 -31 -37Q-43 -6 37 -6Z',G(-42,-66,117,'#ffc971','#ec882b','#934013'));P('M0 42 C-67 32 -85 -49 -36 -61 M-8 25Q-72 2 -43 -50',0,'#b6531966',7);end()}
 let color=bun?Y(40,116,'#ffcf46','#ef9a21','#d87c12'):Y(40,122,'#5c899c','#3f6878','#284451');
 P('M-63 107Q-67 41 0 38Q65 38 63 117L50 135H-50Z',color); 
 for(let i=0;i<2;i++)D(6,76+i*17,4,'#fff0bf');
 let wind=sin(t*11)*v*5;at(-38,48,1,.09*sin(4*t)-.14*v);
 P('M0 14C-30 2 -72 '+(wind-10)+' -108 '+(wind+14)+'L-96 '+(wind+22)+'L-109 '+(wind+34)+'Q-75 '+(wind+23)+' -52 29Q-20 37 0 14',Y(0,30,'#ff8056','#d8402c'));end();
 R(-51,40,101,25,12,Y(48,67,'#ff8256','#df4028'));
 if(bun){wave*=1-S(9.29,9.72,t)}let a=-.33+wave*(1.9+.28*sin(14*t+offset));
 let px=41+44*cos(a)+(bun?46:53)*wave,py=65-60*sin(a);L(36,66,px,py,color,40);
 at(0,0,1,nod);
 const id=bun?partnerAvatar:memberAvatar;
 if(id==='rabbit')bunnyHead(t,joy,v);else if(id==='squirrel')squirrelHead(t,joy,v);else friend(t,joy,v,id,bun);
 if(!bun)cap(t);
 end();
 if(!bun||t<9.7||t>11.44)paw(px,py,-a+.8,bun);end();
}

const lead=810, level=765, speed=932;
function zoom(t){return 1-.087*S(3.49,5.4,t)-.141*S(6.55,9.08,t)+.004*bump(t,9.4,.26)}
function lx(t){return lead-21*bump(t,3.33,.26)+58*S(3.48,4.94,t)-75*S(5.07,6.21,t)-176*S(6.5,8.95,t)+5*bump(t,9.02,.16)}
function travel(t){return motion(t)*speed}
function offset(t){return travel(t)+lead-(lx(t)-600)/zoom(t)-600}
const gold=(x,y)=>Y(x,y,'#ffe7a1','#efb044','#d98418','#a95116');
function wheel(x,r,q,big){
 at(x,-r,r/50);
 D(-5,-1,50,'#273931');D(0,-1,50,Y(-51,50,'#527666','#2f4f44','#263e36'));
 D(0,-1,44,Y(-45,45,'#fff3c4','#eaca7c','#be824e'));
 D(0,-1,37,Y(-37,37,'#4d6453','#64876d'));
 at(0,-1,1,q);for(let i=0;i<8;i++){c.rotate(PI/4);L(0,0,0,33,'#324f42',8);L(1,0,1,32,'#86a582',5)}end();
 D(0,-1,17,'#244637');D(0,-1,14,gold(-16,12));D(0,-1,8,'#ffefbb');
 if(!big){D(25*cos(q),25*sin(q),5,'#ffdc87')}end()
}
function gear(t,dist){
 let r=55,q=dist/r;
 wheel(-119,r,q,true);wheel(7,r,q,true);wheel(131,40,dist/40);
 let x=27*cos(q),y=27*sin(q)-r;
 L(-119+x,y+2,7+x,y+2,'#40291186',17);L(-119+x,y,7+x,y,'#af4b23',15);L(-119+x,y-1,7+x,y-1,'#f79b4c',10);L(-119+x,y-3,7+x,y-3,'#ffd69d',3);
 for(let a of [-119,7]){D(a+x,y,11,'#8e481d');D(a+x,y,8,'#ffde87');D(a+x,y,3,'#926442')}
}
function goldTrim(x,y,w,h){R(x,y,w,h,h*.4,Y(y,y+h,'#fff6af','#f4ae37','#bb701f'));L(x+6,y+2,x+w-6,y+2,'#ffec9870',2)}
function engine(t,v,dist){
 let bounce=(v*3.5*sin(dist/33)+sin(t*3)*.8)-7*bump(t,3.08,.12)-5*bump(t,3.35,.12)+3*bump(t,8.8,.105);
 at(0,bounce);
 R(-215,-117,421,37,13,Y(-113,-76,'#814628','#553124','#35291f'));
 R(-215,-120,421,19,9,Y(-120,-94,'#f8894b','#d2431d','#bd331e'));
 P('M141 -88L198 -88L238 -27L158 -27Z',X(143,236,'#344832','#54856b','#234434'));
 for(let i=0;i<4;i++){let x=151+i*14;L(x,-81,x+25,-34,'#f4d289',5)}
 R(152,-35,94,13,6,Y(-35,-21,'#fb844f','#b13c22'));
 R(-193,-197,205,93,16,Y(-200,-105,'#94c08c','#61956f','#38644e'));
 P('M-194 -173L-194 -295Q-180 -333 -158 -303L-150 -175Z',X(-194,-150,'#2e5f51','#65a581','#468260'));
 P('M-67 -187L-67 -294L-23 -293L-23 -187Z',X(-67,-23,'#385a43','#95b581','#3f7554'));
 R(-208,-327,194,42,19,Y(-327,-284,'#9ebf86','#60926d','#396342'));
 goldTrim(-213,-304,207,13);
 at(-104,-276);rider(t,false,v,bounce,0);end();
 R(-188,-193,168,83,14,Y(-194,-112,'#86bc88','#548d6c','#3c7059'));
 goldTrim(-196,-196,169,12);
 R(-178,-176,146,57,10,Y(-175,-120,'#76a582','#639679'), '#88b087',3);
 D(-109,-148,23,'#ffdf79');D(-109,-148,19,'#bc562d');star(-109,-148,16,.08);if(t<9.7||t>11.42)paw(-148,-192,.15,false);
 // whistle, tank, warm lamp
 R(27,-265,38,66,16,X(27,65,'#b06f22','#ffd168','#bf8127'));goldTrim(18,-254,56,10);
 R(91,-299,49,102,14,X(92,140,'#385442','#6b9870','#3b624c'));
 P('M91 -268L74 -318L155 -318L138 -268Z',X(76,154,'#325347','#629178','#527e63','#284e3e'));
 goldTrim(73,-323,84,17);goldTrim(85,-277,60,12);
 R(-22,-229,207,117,30,Y(-229,-112,'#8eba8d','#76a885','#46775d','#244d40'));
 E(170,-170,36,58,Y(-223,-114,'#5b936a','#487458','#234039'));
 E(184,-169,23,43,Y(-214,-127,'#345949','#4c7b5c'));
 for(let x of [-14,121])R(x,-230,14,116,7,Y(-230,-114,'#ffebab','#eebb60','#b9712a'));
 L(13,-213,106,-213,'#a4ce9c',8);L(16,-202,81,-202,'#beddab84',3);
 D(66,-164,30,'#38664e');D(66,-166,29,gold(-200,-136));D(66,-166,24,'#fff4cd');nut(66,-166,.57,.26,true);
 R(184,-196,28,50,12,X(184,210,'#935118','#e99c3b','#ffd866'));
 E(211,-171,12,22,'#fff7b8');D(218,-171,49,G(216,-171,49,'#fff994e0','#fff28200'));
 goldTrim(-27,-120,235,12);end();gear(t,dist);
}
const slots=[[-73,-201,-.38],[13,-201,.28],[76,-194,-.21],[-37,-206,.11],[54,-217,.52],[-77,-230,-.55],[7,-238,.43],[78,-248,.5],[-40,-261,-.39],[26,-279,.17]];
function car(t,v,dist,k,isDad){
 at(k,0);
 let bump0=isDad?0:slots.reduce((a,s,i)=>a+5*bump(t,1.1+.16*i+.035,.043),0);
 let dy=3.2*v*sin(dist/33+k*.02)+sin(t*3.15+k)*.83+bump0;
 at(0,dy);
 R(-107,-124,214,54,13,Y(-110,-70,'#ab603a','#744838','#543121'));
 R(-116,-185,232,100,17,Y(-185,-88,'#e6873b','#fab774','#f19853','#d36733'));
 if(isDad){at(0,-257);rider(t,true,v,dy,2.1);end()}
 else{
 for(let i=0;i<slots.length;i++){
 let [x,y,a]=slots[i],d=t-(1.10+i*.16);if(d<0)continue;
 nut(x,y-abs(sin(d*16)*exp(-7.7*d))*27,1.10+.044*(i%3),a+sin(t*11+i)*v*.044,i%3===0)
 }
 }
 R(-115,-177,230,82,13,Y(-179,-95,'#d87435','#ffc37b','#f7944c','#df692e'));
 for(let i=-3;i<=3;i++){
 R(i*31-14.1,-172,28.2,69,4,Y(-171,-105,'#d67332','#ffa95c','#f89954','#f3954d'));
 L(i*31-11,-159,i*31-11,-114,'#ffc684',2.1)}
 R(-120,-189,240,22,11,Y(-189,-167,'#ffdd9c','#ffb56c','#f8934f','#de793c'));
 R(-121,-107,242,17,8,Y(-107,-90,'#ffbd65','#c96327'));
 for(let x of [-99,99]){R(x-10,-170,20,70,6,Y(-170,-99,'#d36832','#e17a3d','#ce6029'));for(let y of [-157,-119]){D(x,y,4.5,'#984622');D(x,y-1.2,3.7,'#ffe5a1')}}
 if(isDad){R(-48,-159,96,46,22,'#c96b35');R(-47,-162,94,46,21,'#fff2c7');heart(0,-138,19);paw(-51,-187,-.25,true)}
 else{R(-57,-160,114,46,19,'#c8652f');R(-56,-163,112,46,19,'#fef3cc');if(t<1.1){nut(0,-140,.61,-.24,true);shine(28,-144,9,0,'#edaf43');shine(-29,-135,7,0,'#edaf43')}else{fitted((earned?'+':'')+compact(cargo(t)),0,-140,29,94,'#92451d',700,.5)}}
 end();for(let i of [-69,69])wheel(i,42,dist/42,false);
 end()
}
function steam(t,v){
 for(let i=0;i<36;i++){let ti=i<5?(-1.22+i*.85):(2.84+(i-5)*.206);
 if(ti>8.98 && i%4!==0)continue;
 let age=t-ti;if(age<0||age>1.82)continue;
 let rise=(v?.98:1)*age, q=1-S(1.3,1.82,age);
 let x=115-(travel(t)-travel(ti))*.77-32*age+sin(9*age)*9,y=-325-rise*(157-22*age);
 at(x,y,(.31+age*.84),-.34+age*.4);
 al((1-S(.24,1.78,age))*.91*S(0,.12,age));
 if(i===5||i===7||i===23||i===34)heart(0,0,44,0,'#ffffec');
 else{D(0,0,25,'#fffdf1');D(-21,1,18,'#fffdf4');D(14,5,17,'#fffdf4');D(-5,-10,20,'#fffdf5')}
 end()
 }
}
function convoy(t){
 let z=zoom(t),x=lx(t),v=vel(t),dist=travel(t);
 at(x,level,z);
 for(let [a,w]of[[-620,169],[-350,169],[0,258]])posshadow(a,2,w,18,.54);
 steam(t,v);
 L(-672,-81,-66,-81,'#503225',18);L(-670,-85,-66,-85,'#a37545',5);
 car(t,v,dist,-627,false);car(t,v,dist,-354,true);engine(t,v,dist);
 let touch=S(9.67,10.37,t)-S(11.05,11.46,t);
 if(touch>0){
 let y=-187-64*touch,x1=-282+37*touch,x2=-148-65*touch;
 if(touch>.60){D(-229,y,92,G(-229,y,92,'#fffc977e','#fffb9000'))}
 al(S(0,.12,touch));
 L(-315,-211,x1,y,Y(-250,-190,'#ffdc54','#e9911d'),34);L(-147,-214,x2,y,Y(-250,-190,'#79a2af','#43788a'),35);
 paw(x1,y,-.21,true);paw(x2,y,.24,false);
 let sp=bump(t,10.46,.16);
 for(let j of [0,1,2,3,4]){let a=-PI/2+(j-2)*.59;let r=44+(t-10.32)*44;if(sp>.04)shine(-229+r*cos(a),y+r*sin(a),sp*18,.25,'#ffec81')}
 }
 end()
}

// A tiny movie palace at the end of the line. Local units: 460 x 455.
function drawCinema(ctx, t=0) {
  const c=ctx, tau=2*Math.PI;
  c.save();
  c.lineJoin='round'; c.lineCap='round';
  function paint(g,s){s.forEach((p,i)=>{if(Array.isArray(p))g.addColorStop(p[0],p[1]); else g.addColorStop(i/(s.length-1),p)}); return g;}
  const g=(x1,y1,x2,y2,...s)=>paint(c.createLinearGradient(x1,y1,x2,y2),s);
  const v=(ya,yb,...s)=>g(0,ya,0,yb,...s), h=(xa,xb,...s)=>g(xa,0,xb,0,...s);
  const shine=(x,y,r,...s)=>paint(c.createRadialGradient(x,y,0,x,y,r),s);
  function draw(p,f,stroke,w=1){if(f){c.fillStyle=f;c.fill(p)} if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p)}}
  function path(d,f,stroke,w){draw(new Path2D(d),f,stroke,w)}
  function rr(x,y,w,h,r,f,s,a){let p=new Path2D();p.roundRect(x,y,w,h,r);draw(p,f,s,a);return p}
  function oval(x,y,a,b,f,ar=0){let p=new Path2D();p.ellipse(x,y,a,b,ar,0,tau);draw(p,f)}
  function ball(x,y,r,f){oval(x,y,r,r,f)}
  function glow(x,y,r,f){ball(x,y,r,shine(x,y,r,f,'rgba(255,203,69,0)'))}
  function mirror(fun){for(let i=0;i<2;i++){c.save();if(i){c.translate(460,0);c.scale(-1,1)}fun(i);c.restore()}}
  function star(x,y,r,a=0){
    c.save();c.translate(x,y);c.rotate(a);c.scale(r/25,r/25);
    const d='M-3 -21Q0 -29 4 -21L9 -11L20 -9Q29 -8 22 -1L15 6L17 18Q18 25 11 22L0 16L-11 22Q-18 25 -17 18L-15 6L-23 -2Q-29 -9 -21 -9L-9 -11Z';
    c.save();c.translate(0,3);path(d,'#d88432');c.restore();
    path(d,g(-5,-22,6,21,'#fff9a5','#ffd24a','#ffae22'), '#ffdc71',1.4);
    path('M-20 -6L-8 -8Q-6 -8 -5 -11L0 -21',null,'#fff7c2',3);
    c.restore();
  }
  function spark(x,y,r,a=0){c.save();c.translate(x,y);c.rotate(a);c.scale(r/16,r/16);path('M0 -18Q2 -1 14 0Q2 1 0 18Q-2 1 -14 0Q-2 -1 0 -18Z','#fff9ce');c.restore()}
  // Layered plaster and rounded cornices.
  rr(32,139,396,302,40,h(32,428,'#bc673b',[.05,'#ffd59f'],[.23,'#fff4d6'],[.68,'#ffda99'],[.95,'#ffc17d'],'#b45735'));
  rr(52,113,356,113,38,v(113,160,'#fff2c9','#f7b979','#ea8d47'));
  rr(37,109,386,36,16,v(109,145,'#ff9565','#f6643f','#b13721'));
  rr(46,111,369,7,4,'#ffca8aa6');
  rr(96,86,268,60,24,v(86,114,'#ffcc88','#e06539','#cb5327'));
  rr(107,87,246,10,5,'#ffeba0');
  path('M112 142C121 31 339 31 348 142Z',v(49,142,'#ffb06e','#f0754a','#de5731'));
  path('M115 133C131 34 324 31 345 133',null,'#ffcf7a',5);
  // Window behind tied stage drapes.
  rr(96,235,268,196,11,v(250,421,'#582930','#81402e','#da8140'));
  rr(104,254,252,177,6,v(255,431,'#372332','#6b3544','#a15b44'));
  rr(151,275,158,147,26,v(275,421,'#67322d','#ad6144','#914c36'));
  rr(159,282,142,131,19,v(282,419,'#ffbd63','#e68442','#975137'));
  rr(164,286,132,121,16,v(286,407,'#66354a','#9b5361','#be7055'));
  c.save();
  let glass=rr(165,286,130,119,15,null);c.clip(glass);
  path('M146 310L178 277H234L144 367ZM158 371L247 278H264L158 389ZM203 423L331 296V330L233 423Z','#ffe0e125');
  c.restore();
  rr(225,284,10,130,3,h(225,235,'#af5a2f','#ffc26d','#be662f'));
  rr(158,384,144,31,2,v(384,415,'#dc874a','#a25338'));
  rr(157,382,146,5,2,'#ffb660');
  for(let xx of [214,246]){
    rr(xx-5,337,10,28,5,'#783640');
    rr(xx-5,334,10,27,5,h(xx-5,xx+5,'#d88b2b','#ffe496','#c97828'));
    rr(xx-3,336,4,17,2,'#ffefae');
  }
  // Top of curtain.
  path('M96 247H364L357 312Q260 310 230 261Q201 312 102 312Z',v(250,310,'#621d26','#e54935','#ac3025'));
  mirror(()=>{
    // Opulent fabric folds.
    path('M86 245L219 246Q198 317 134 336Q154 364 161 417Q144 427 128 416Q108 428 90 417Z',g(101,259,183,306,'#801d25','#ea3e2d','#ff7251','#bf2722','#f34c36','#9c2721'));
    path('M123 337C159 316 180 270 180 244L144 246Q142 310 112 337Z',h(115,167,'#8b1b2455','#ff5e4899','#ff957dcc'));
    path('M126 338C175 314 193 289 213 246',null,'#ff916c',3.5);
    path('M90 338L137 338Q151 360 161 417Q144 422 127 416Q108 425 89 416Z',h(98,160,'#981d26','#f0472e','#fb6843','#b42b27','#f35432','#bc3424'));
    path('M132 339Q145 382 145 415',null,'#ff886299',5);
    path('M98 328Q116 332 137 324L141 339Q122 350 97 344Z',v(324,349,'#ff9d29','#ffdb70','#c66d16'));
    path('M99 332Q119 336 137 328',null,'#ffe791',2.5);
    path('M137 331Q155 338 151 355',null,'#fac05f',3.2);
    path('M145 352Q151 345 156 352L161 369Q151 373 141 369Z',h(141,161,'#c66614','#ffdd66','#e88d25'));
    ball(151,351,5,'#ffce5c');
    // Glazed fluted side pillars.
    rr(35,209,69,219,12,h(35,104,'#e49557','#ffe8ad','#fff3d9','#ffd695','#e5a35f','#bc703e'));
    for(let j=0;j<3;j++){
      let x=46+17*j;rr(x,276,11,123,5,h(x,x+11,'#cc762d42','#f5c17b47','#ffedb482'));
    }
    rr(26,398,87,36,12,v(398,434,'#ffe4a8','#f6aa63','#bf663c'));
    rr(22,394,94,14,7,v(394,408,'#fff4cd','#ffd69a','#e58649'));
    // Vintage wall sconces.
    rr(48,290,43,68,18,h(48,91,'#a9512d','#ed9952','#a75528'));
    rr(51,295,37,58,17,g(56,300,83,345,'#873c28','#f4a139'));
    rr(60,287,19,66,8,'#c6632d');
    rr(53,295,33,48,15,h(53,86,'#ffac2e','#fff5be','#fffde1','#ffcb46'));
    rr(51,290,37,12,6,v(290,302,'#ffe987','#fcad3a','#b25e20'));
    rr(51,338,37,12,6,v(338,350,'#ffe987','#fcad3a','#b25e20'));
    glow(69,318,43,'#ffdf76a6');
  });
  // The red carpet and steps.
  rr(32,421,396,20,6,v(421,441,'#fff0b8','#fab36b','#cb733e'));
  rr(20,434,420,14,7,v(434,448,'#ffd18b','#eea460','#c36b41'));
  path('M148 411H312L353 448H106Z',v(411,448,'#a03128',[.24,'#ff6746'],[.31,'#d23b28'],[.54,'#aa2923'],[.63,'#ff734e'],[.73,'#ec452f'],'#bb2c27'));
  mirror(()=>path('M159 411L120 446',null,'#ffb953',4));
  rr(32,225,395,71,12,v(250,296,'#783317a1','#853d1900'));
  // Popcorn pail.
  function kernel(x,y,r,angle){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r);
    let d='M-.89 .28C-1.23 -.06 -.98 -.7 -.5 -.68C-.28 -1.19 .38 -1 .53 -.61C1.15 -.52 1.09 .03 .83 .31C.78 .82 .3 .94 -.01 .73Q-.8 .92 -.89 .28Z';
    path(d,shine(-.35,-.46,1.68,'#ffffde','#fff3ad','#f8c146','#cb7622'));
    path('M-.95 .12C-1.07 -.3 -.74 -.75 -.3 -.57C-.37 -.91 .25 -1 .34 -.62Q.27 -.27 -.09 -.21Q-.51 -.34 -.54 -.04Q-.83 .36 -.95 .12Z','#fffceb');
    path('M-.12 .38Q-.17 .05 .12 .02Q.25 .33 .52 .3Q.37 .62 -.12 .38Z','#d782163d');
    c.restore();
  }
  oval(230,64,83,38,'#ec9e2c');
  for(const [x,y,r,a] of [[196,32,23,.24],[234,25,24,-.4],[266,35,24,.23],[170,50,21,-.3],[289,51,21,.6],[227,51,23,.2],[200,56,21,-.62],[258,53,21,.37],[311,66,16,.45],[148,66,16,-.22],[177,70,21,.19],[227,73,18,.91],[280,69,18,-.18]]){
    kernel(x,y,r,a);
  }
  const bucket=new Path2D('M138 80Q230 69 322 80L308 159H152Z');
  draw(bucket,h(138,322,'#bd3424','#ff5c38','#fb4932','#cf3025','#96201f'));
  c.save();c.clip(bucket);
  for(let i=-2;i<=2;i++){
    const xx=230+i*39, xb=230+i*32, a=(3-Math.abs(i))*1.7;
    path('M'+(xx-8-a)+' 78 L'+(xx+8+a)+' 78 L'+(xb+6+a)+' 160 L'+(xb-6-a)+' 160Z',h(138,322,'#edb88b','#fff8dc','#fff6db','#ffdda6','#d8926c'));
  }
  draw(bucket,v(85,118,'#77211188','#dc660d00'));
  draw(bucket,v(125,159,'#96201f00','#74180d99'));
  c.restore();
  rr(125,76,210,20,10,v(76,96,'#ffffdc','#ffe395','#d88338'));
  rr(133,77,185,6,3,'#fff8d0');
  star(99,70,29,-.24);star(361,70,29,.24);
  spark(133,32,11+3*Math.sin(t*4.8),.14);
  spark(327,37,11+3*Math.cos(t*4.8),-.1);
  // Porcelain and lacquer illuminated sign.
  rr(11,148,438,122,35,v(148,270,'#e2803d','#f39c4c','#d05b2f','#a94025'));
  rr(6,140,448,121,34,v(140,261,'#ffde8b','#ffb541','#ff9e39','#eb692a'));
  rr(9,140,442,115,31,v(140,255,'#fff8bc','#ffbd4b','#ffc75e','#ffdf68'));
  rr(12,144,436,107,29,v(144,251,'#e65437','#f95c32','#cd312a','#e44325'));
  rr(30,161,400,73,18,v(161,234,'#ae3821','#ff9e33','#ffdd75'));
  rr(34,166,392,63,15,v(166,229,'#ffbb64','#ffebae','#fff6d2','#ffeeb2','#ffc865'));
  rr(41,172,378,51,12,null,'#f5ab4a87',1.4);
  mirror(()=>{
    for(let j=-1;j<2;j++){
      let y=198+10*j, d=Math.abs(j)*9;
      rr(57+d,y-2,40-2*d,4,2,'#e9953f');
    }
    star(121,197,16,-.13);
  });
  c.textBaseline='middle'; c.textAlign='center';
  c.font='900 48px "Noto Sans CJK KR", sans-serif';
  c.lineWidth=.7;
  if ('letterSpacing' in c) c.letterSpacing='0px';
  for (const [i,ch] of [...'영화관'].entries()){
    const x=230+51*(i-1);
    c.fillStyle='#fffde0';c.fillText(ch,x,198);
    c.fillStyle=c.strokeStyle=v(171,221,'#a34e2d','#833322','#68242b');
    c.strokeText(ch,x,195);c.fillText(ch,x,195);
  }
  function bulb(x,y,index){
    const pulse=.5+.5*Math.sin(index*1.47-t*6.5);
    ball(x,y+.9,7.35,'#b04018');ball(x,y,6.8,'#fc912a');
    glow(x,y,12+6*pulse,'#ffd93b');
    ball(x,y,5+pulse*.8,shine(x-1,y-2,7,'#fffef2','#fffac6','#ffca4c'));
    c.save();c.globalAlpha*=.72*pulse;ball(x,y,5.4,'#fffde0');c.restore();
  }
  for(let i=0;i<19;i++){bulb(41+i*21,152,1+i);bulb(41+i*21,243,24-i)}
  for(let i=0;i<5;i++){let x=[25,21,21,21,25][i];bulb(x,162+i*18,1-i);bulb(460-x,162+i*18,i+20)}
  c.restore();
}

function cloud(x,y,s){
 at(x,y,s);
 let p=P("M-140 18 Q-160 16 -153 1 Q-146 -19 -115 -16 Q-94 -69 -42 -51 C-21 -124 78 -104 74 -40Q105 -46 118 -17C175 -16 176 18 140 18Z",Y(-84,18,'#fffcf4','#fffcf4','#fff3dd'));
 P("M-98 -32Q-70 -63 -38 -42 M-26 -60 Q4 -108 50 -70",0,'#fffefa',7);E(-94,34,42,5,'#fffce9af');end()
}
function sky(t,off){
 R(0,0,W,H,0,Y(0,700,'#98d6f0',[.28,'#c2e8f7'],[.66,'#fff0d7'],'#ffeabb'));
 R(0,0,W,600,0,G(598,99,520,'#fffbe790','#fffbe700'));
 let sx=1059+off*.015,sy=123+sin(t/3.8)*17;
 at(sx,sy,.88); D(0,0,171,G(0,0,171,'#fffeb1be','#fff4a600'));
 for(let a=0;a<12;a++){at(0,0,1,a*PI/6+.04*sin(t*1.9));L(76,0,89+2.5*sin(t*3+a),0,'#fff7b4',8);end()}
 D(0,0,56,Y(-53,56,'#fff49d','#ffdb5d','#ffc04f'));
 for(let i of [-1,1]){E(i*18,2,3.4,6,'#8c521e');E(i*32,12,9,5.5,'#ff9c5b')}
 P('M-8 10q8 10 16 0',0,'#ac5c2a',3.2);end();
 for(let j=0;j<2;j++){let ox= -off*.215-t*6.5+1760*j;cloud(86+ox,179,.84);cloud(299+ox,330,.41);cloud(1172+ox,273,1.15);cloud(1514+ox,58,.46)}
 for(let i=0;i<4;i++){let x=fold(920+48*i-off*.36+19*t,1820)-410,y=334+16*sin(3*i+2)+9*sin(1.14*t);
 at(x,y,.67,.12);al(.75);let fl=9+5*sin(4*t+i);P('M-15 -'+fl+'Q-4 -8 0 1Q4 -8 15 -'+fl,0,'#6695a0',3.2);end()}
}
function tree(x,y,s,n,type=0){
 let pal=[['#e1e691','#bbcc64','#789955'],['#b8d88b','#92b360','#567d53'],['#ffe48b','#f6b853','#cf8741'],['#9fcca2','#78a980','#487868']][type%4];
 at(x,y,s);let r=seed(n);
 posshadow(1,0,87,12,.15);
 for(let [a,b,sz] of [[-39,-161,59],[37,-170,62],[4,-211,72],[-7,-140,66]]){
 E(a,b,sz,sz*1.12,G(a-29,b-46,sz*1.95,...pal));
 for(let i=0;i<10;i++){let v=r()*6.28,z=sz*r()*.92;E(a+cos(v)*z,b+sin(v)*z,2.8+r()*3,2+r(),'#fff3b12d',r()*3)}}
 P('M-11 0Q-6 -59 -9 -107L-50 -154Q-52 -164 -45 -162L-5 -129L-3 -198Q4 -212 6 -191L8 -149L45 -181Q57 -181 47 -169L7 -122L9 -41L13 0Z',X(-11,13,'#ba8950','#ae7341','#925731'));
 for(let i=0;i<5;i++){let a=r()*93-48,b=-183-r()*73;E(a,b,9,4,'#ffffba93',r()*3)}
 end()
}
function cottage(x,y,s,n=0){
 at(x,y,s);posshadow(0,-1,130,17,.25);
 R(-86,-122,170,122,12,Y(-117,0,'#efb46a','#ffe9b4','#f9cb8b'));
 R(34,-190,28,71,6,'#c3714a');R(30,-195,36,12,4,'#fff1c8');
 R(-105,-139,212,28,11,'#de8654');
 P('M-92 -131L0 -204L92 -131Z',Y(-204,-123,'#eda46b','#ffd996','#ffdd9a'));
 P('M-102 -129L-8 -208Q0 -214 8 -208L103 -130',0,n?'#588476':'#da633d',27);P('M-102 -138L-8 -216Q0 -221 8 -216L103 -139',0,n?'#85a884':'#ff9460',14);
 R(-24,-84,48,94,[25,25,0,0],X(-24,24,'#ac6340','#dd9152','#aa5a32'),'#ffeec7',6);
 D(13,-35,4,'#ffd757');for(let i of [-1,1]){R(i*54-16,-93,32,42,8,'#99c2bb','#fffbdb',7);L(i*54,-92,i*54,-51,'#fff2d1',4);L(i*54-17,-73,i*54+16,-73,'#fff6df',4)}
 heart(0,-147,21,0,'#fff2c9');R(-35,-4,70,10,5,'#cfa075');end()
}
function world(t,off,z){
 sky(t,off);
 let gr=Y(440,705,'#b4cfa5','#97b68a');
 for(let layer=0;layer<3;layer++){
 let a=-off*[.11,.21,.345][layer],rr=seed(217+layer),y=490+layer*65;
 for(let j=-1;j<10;j++){
 let x=a+j*363;
 let sz=rr()*87+107;
 if(x<-570||x>1770)continue;
 E(x,761,485,sz+726-y,layer===0?Y(320,586,'#b3d5c6','#c7e0c4','#bed6aa'):layer===1?Y(395,574,'#b1cf98','#b4d38c','#84b080'):gr)
 }
 }
 let random=seed(33);
 for(let i=0;i<26;i++){let x=-off*.48+i*147-205,y=596+26*sin(i*2),v=.3+.24*random();if(x<-112||x>1320)continue;
 if(i%3===2)cottage(x,y,v+.04,i%2);else tree(x,y,v,i,1+(i%3))}
 R(0,584,W,H-584,0,Y(584,960,'#b4c76f','#d7dc88','#efcc77','#acbd5b'));
 at(600,level,z);c.translate(-600-off*.72,-level);
 for(let [x,s,p]of [[-26,1.02,1],[71,.59,0],[1113,.84,0],[1220,1.22,1],[1532,.71,2],[1916,.92,1],[2161,.65,3],[2258,1.23,1],[2425,.83,0],[2685,1.15,2],[2838,.7,1],[3290,1.07,0],[3440,.76,2],[4040,.85,1]]){
 if(x-off*.72<-340||x-off*.72>1540)continue; tree(x,657,s,Math.round(x),p)
 }
 for(let [x,s,n]of[[1395,1.20,0],[1675,.77,1],[2060,.87,0],[2580,1.12,0],[3005,.99,1],[3191,.75,0]]){if(x-off*.72>1470||x-off*.72<-260)continue; cottage(x,654,s,n)}
 // hillside windmill
 let wx=1836;
 if(wx-off*.72<1550&&wx-off*.72>-260){
 at(wx,646,1.01);P('M-72 0 L-46 -215H46L73 0Z',X(-66,66,'#e6a760','#fff4c5','#f1cb8d'));R(-22,-68,44,72,[22,22,0,0],'#b86437');
 P('M-75 -202L-7 -290Q0 -297 7 -290L75 -202Q82 -195 69 -192H-69Q-82 -194 -75 -202',X(-76,76,'#fba36c','#eb7452','#b0482b'));
 at(0,-196,1,.82*t);for(let i=0;i<4;i++){c.rotate(PI/2);R(-9,-172,38,126,4,'#fff6d7','#bf803c',5);L(-8,-170,-8,0,'#bf803c',8);for(let j=1;j<=4;j++)L(-9,-172+j*25,26,-172+j*25,'#c98c52',4)}D(0,0,21,'#b96a31');D(0,0,13,'#fffacc');end();end()
 }
 end()
 for(let i=0;i<36;i++){let x=fold(i*64-off*.71,2250)-216, y=632+17*sin(i*2.3);
 if(x<-85||x>1295)continue;let h=32+i%5*7;
 E(x,y,69,h,Y(y-h,y+31,i%3?'#b1c46c':'#95b263','#749b53'));E(x-11,y-h+13,8,4,'#fffda767',-.45);
 }
 if(t>6.6){
 let dx=968+(offset(9.2)-off)*.82;
 if(dx<1540){posshadow(dx,675,235,28,.28);at(dx-195,298,.848);terminus(t);end()}}
 // warm haze
 R(0,305,W,360,0,Y(305,665,'#fff1cc03','#fff1cc0b','#fff4cf39'));
 // fence
 let x0=-fold(off*.85,156);
 for(let y of [663,695]){R(-10,y-5,W+20,14,3,Y(y-5,y+10,'#fff8d7','#ecc180'))}
 for(let i=0;i<10;i++){let x=x0+156*i;R(x,632,21,92,7,X(x,x+21,'#fff7cb','#ffebbe','#e3b178'));D(x+10,666,2,'#be8662')}
 for(let i=0;i<40;i++){let x=fold(i*79-off*.89,3160)-130,y=718-8*sin(i*2.3);
 if(x< -91||x>1291)continue;let h=16+i%5*8;E(x,y,67,h,Y(y-h,y+12,i%3?'#d9e473':'#99bb54','#aebb51'))}
}
function rail(t,off,z){
 R(0,718,W,200,0,Y(718,910,'#c0cc68','#c8ce65','#f5dc98','#c3d36d'));
 at(600,level,z);c.translate(-600,0);
 R(-470,-32,2200,100,0,Y(-35,63,'#d7b078','#e7bd7d','#ca9b65','#f3d697'));
 for(let y of [-19,-14])R(-480,y,2240,7,0,y===-19?'#ffe7a6':'#986348');
 let xs=-fold(off,98);for(let i=-3;i<19;i++){
 let x=xs+i*98;at(x,0,1,0);let skew=(x-600)*.032;
 c.transform(1,0,skew/70,1,0,0);
 R(-29,-23,58,73,7,'#754027');R(-29,-31,58,73,7,Y(-36,48,'#e5a661','#ae6d36','#ca8846'));
 L(-21,36,22,36,'#efb777a6',3);
 for(let k=0;k<3;k++){L(-22+k*13,26,-22+k*13,17+i%3*3,'#8b4c2366',2)}
 L(15,30,24,30,'#784821',4);
 end()}
 R(-470,1,2180,15,1,Y(1,17,'#d18a43','#84553e','#593a30'));
 R(-470,-2,2180,9,2,Y(-2,7,'#fff9da','#ffdda1','#d79458'));
 end();
}
function flower(x,y,s,t,i){
 at(x,y,s,.15*sin(t*3+i*.47));
 let co=['#fffdf0','#ffae5c','#fffaf0','#ff8368','#fffdf6'][i%5];
 P('M1 -5Q-4 10 1 46',0,'#729e3c',4);E(-10,29,14,6,'#68a344',.64);E(13,23,14,6,'#80ac39',-.59);
 for(let j=0;j<6;j++){c.rotate(TAU/6);E(0,-13,7.7,11,co)}D(0,0,9,Y(-8,9,'#ffe46a','#f3a924'));end()
}
function grass(t,off,z){
 let p=off*1.27+27;
 P('M0 840 Q172 818 343 848T705 855T1200 829V978H0Z',Y(805,970,'#e0e780','#cad868','#a9bb51'));
 for(let i=0;i<57;i++){
 let x=fold(i*122-p,1850)-150,y=890+43*sin(i*8.18)+.43*(i-5);
 if(x< -65||x>1265)continue;let h=23+i%4*13;
 E(x,y,55,h,Y(y-h,y+19,i%3?'#c2d95f':'#9abb53','#91b74f','#82a942'))}
 for(let i=0;i<95;i++){let x=fold(i*227-p,1730)-154,y=868+66*sin(i*5.22)+.46*i;
 if(x< -65||x>1245)continue;
 if(i%3===0)flower(x,y,.50+.66*frac(i*7.25),t,i);
 else{E(x,y,5+i%4,13+i%5*2,i%4?'#f1ee8d':'#80a83f',.56+sin(t+i)*.21);E(x-15,y,7,15,'#81a53e',-.56);D(x+18,y-9,3+(i%4)*.61,'#fffbba')}}
 for(let i=0;i<21;i++){let x=fold(i*89-p*1.25,1869)-60,y=997+38*sin(i*5.2);
 if(x< -105||x>1305)continue;
 let h=45+i%5*10;E(x,y,109,h,Y(y-h,y+20,i%3?'#9dc651':'#8ab958','#75a546','#4e8b44'));if(i%2)flower(x,y-62,1.57,t,i)}
}

function trail(t){
 let z=zoom(t),x=lx(t);at(x,level,z);at(-627,0);
 for(let i=0;i<10;i++){
 let [ex,ey,a]=slots[i],dt=t-1.10-.16*i;
 if(dt<-.77||dt>.33)continue;
 if(dt<0){
 let p=1+dt/.77;
 let sx=188+(i%2)*26,sy=-474;
 function coords(q){return [mix(sx,ex,q)-92*sin(q*PI),mix(sy,ey,q)-84*sin(q*PI)]}
 for(let j=1;j<=8;j++){let k=p-.022*j;if(k<=0)continue;let [xx,yy]=coords(k);
 at(xx,yy);al(1-j/9);D(0,0,(10-j)*1.4,'#ffe483');end()}
 let [xx,yy]=coords(p);
 at(xx,yy);D(0,0,62,G(0,0,62,'#fff791b6','#fff17700'));end()
 nut(xx,yy,(1.10+.044*(i%3))*S(0,.22,p),a-3*(1-p),i%3===0);shine(xx+27,yy+18,9*sin(PI*p),.2,'#fffef1');
 }else{
 for(let j=0;j<4;j++){let a=j*1.46+.17;let r=26+dt*124;
 shine(ex+cos(a)*r,ey-16+sin(a)*r,(1-dt/.33)*16,a*.3,'#fff7a7')}
 }}
 end();end()
}
function bannerText(str,x,y,size,sz=1){
 at(x,y,sz);
 sh(2,4,'#fff9e591');
 fitted(str,0,0,size,788,'#332e25',700,.95);clearSh();
 end()
}
function meter(t){
 let n=Math.floor((t-1.1+.00001)/.16)+1;n=max(0,min(10,n));let tick=0;
 for(let i=0;i<10;i++){tick+=bump(t,1.15+i*.16,.047)}
 let a=S(2.44,2.62,t);
 at(600,259,1+.064*bump(t,2.675,.102));sh(18,7,'#79470c1b');
 R(-242,-43,484,86,46,Y(-43,43,'#fffffa','#fff9e9'),'#ffffff',3);clearSh()
 nut(-192,-1,.88+tick*.063,.23+.05*sin(4*t),true);R(-143,-11,210,23,13,'#eddfc6');
 let p=210*min(1,(startBalance+cargo(t))/cost);
 R(-143,-11,p,23,13,a>.5?Y(-11,12,'#faaa3e','#f0811c'):Y(-11,12,'#ff9060','#fc583a'));
 if(p>28)L(-132,-5,p-156,-5,'#fff3b561',3.5);
 if(p>12)D(p-154,.5,6,'#fff6b1');
 at(153,0,1+.035*tick);
 if(cost>999){fitted(compact(startBalance+cargo(t)),0,-15,28,136,'#63371a');fitted('/ '+compact(cost)+'개',0,15,24,136,'#69351f');}
 else fitted(compact(startBalance+cargo(t))+' / '+compact(cost)+'개',0,0,39,142,'#63371a');end()

 if(a>.1){shine(-182,-30,16+.5*sin(t*11),-.2,'#ffb319');shine(65,-20,10+sin(t*7)*5,0,'#ffc326')}
 end()
}
function journey(t){
 at(600,255);
 R(-222,-7,444,14,8,'#ffffffbc');let p=sat((motion(t)-.34)/(3.90-.34));let x=-185+370*p;
 if(x>-226)R(-222,-7,x+222,14,8,'#ff7644');
 for(let i=0;i<6;i++)D(-222+i*88.8,0,4.4,i*.2<=p?'#fff3a7':'#9bb5ab');
 D(-231,0,31,'#fff9e5');at(-231,1,.72);P('M-24 -4L0 -24L24 -4V21H-24Z','#ff925c');P('M-30 -1L0 -28L30 -1',0,'#df5535',9);R(-6,4,12,18,5,'#fff4b5');end();
 D(231,0,31,'#fff9e5');
 if(destination==='영화관'){at(231,0,.78);R(-23,-18,46,37,5,'#475666');R(-24,-23,48,13,3,'#303b4d');for(let i=0;i<3;i++)L(-20+15*i,-13,-14+15*i,-20,'#fff',5);P('M-6 13V-5L9 4Z','#fff');end();}else star(231,0,25);
 D(x,0,23,'#fff');D(x,0,17,Y(-17,17,'#ff9a5d','#f84f38'));heart(x,0,10,0,'#fffaf1');
 end()
}
function ticket(t){
 let a=S(8.85,9.38,t),b=bump(t,9.36,.17);
 at(600,180-125*(1-a),.52+.48*a+.061*b,.09*(1-a));al(a);
 sh(21,11,'#af66262e');
 const p="M-334 -117H334Q364 -117 364 -87V-30C326 -29 326 29 364 30V87Q364 117 334 117H-334Q-364 117 -364 87V30C-326 29 -326 -29 -364 -30V-87Q-364 -117 -334 -117Z";
 P(p,Y(-117,117,'#fff9e1','#fff5d5','#ffe6a9'),'#f8aa4c',5);clearSh()
 at(0,0,.966,0,.906);P(p,0,'#edb965',2);end()
 for(let j of [-1,1]){
 c.setLineDash([6,10]);L(j*278,-99,j*278,99,'#e6ab56',3);c.setLineDash([]);
 for(let i=0;i<6;i++)R(311*j-11,-85+i*31,22,12,3,'#efab55');
 }
 R(-142,-88,284,57,29,Y(-88,-29,'#ff8254','#ee4f33'));fitted(stamp,0,-60,34,252,'#fffef5',700,.42);
 fitted(displayName(title,13),0,13,62,515,'#532a1e',700,.82);
 for(let i of [-1,1]){L(150*i,73,35*i,73,'#e6b15d',2.1);star(199*i,-60,21.5,(-.09+t*.12)*i);shine(235*i,-44,12*sin(t*3)**2+6,0,'#ffbb30')}
 heart(0,74,18+6*bump(t,10.42,.14)+3*bump(t,10.69,.14));end()
}
function titles(t){
 let out=1-S(8.38,8.84,t);
 if(out>0){at(0,-(1-out)*40);al(out);
 brand(600,66,.98);
 let p=S(2.52,2.72,t),q=S(4.25,4.75,t);
 if(p<1){at(0,-p*18);al(1-S(0,.49,p));bannerText(startride,600,151,70);end()}
 if(p>0&&q<1){at(0,20*(1-p)-q*19);al(S(.5,1,p)*(1-S(0,.49,q)));bannerText(stage==='goal'?'목표를 달성했어!':'보상기차 출발!',600,151,77,.94+p*.06+.073*bump(t,2.81,.14));
 for(let i of [-1,1]){star(600+(stage==="goal"?384:284)*i,149+8*sin(t*8),26,.4*i);shine(600+(stage==="goal"?410:324)*i,125,12,0,'#ffba36')}end()}
 if(q<1){at(0,0);al(1-S(0,.49,q));meter(t);end()}
 if(q>0){at(0,17*(1-q));al(S(.5,1,q));bannerText(caption,600,151,64);journey(t);end()}
 end()}
 if(t>=8.85)ticket(t)
}
function celebrate(t,when,qty,front){
 const d=t-when;if(d<0||d>3.5)return;
 const rnd=seed(Math.floor(when*789)+Number(front)+53);let cols=['#ff7353','#f2a91f','#fff9cc','#fc9986','#6db792','#fbce44','#fa7a39'];
 for(let i=0;i<qty;i++){
 let a=rnd(),s=i%2===0?-1:1,dt=d-rnd()*.32,g=740+145*rnd(),h=rnd()*236,w=(front?98:300)+rnd()*310;
 let y0=605+h,u=740+rnd()*370;
 let x=600+s*(605-w*dt*.76)+48*sin(dt*3.2+i)*dt;
 let y=y0-u*dt+.5*g*dt*dt;
 if(dt<0||y>959||(front&&x>261&&x<941))continue;
 at(x,y,.46+.6*a,i+dt*(4+2*a));al(S(0,.085,dt)*(1-S(806,958,y)));
 if(i%9===0)star(0,0,15,dt);else R(-7,-11,14*max(.17,abs(sin(7.4*dt+i))),22,3,cols[i%cols.length]);end()
 }}
function render(t){
 let off=offset(t),z=zoom(t);world(t,off,z);rail(t,off,z);
 celebrate(t,2.61,76,false);celebrate(t,8.9,141,false);
 convoy(t);trail(t);
 grass(t,off,z);
 if(t>10.27){
 let s=S(10.27,10.83,t)+.12*bump(t,10.84,.12)+.09*bump(t,11.23,.11);at(440,379+154*(1-S(10.27,10.88,t)),s,-.13+.08*sin(4*t));heart(0,0,48);shine(-45,-34,15,.45,'#ffbb3e');shine(59,0,16,.01,'#ffbb3e');end()}
 celebrate(t,2.56,21,true);celebrate(t,8.96,49,true);
 titles(t);
}

 return (t)=>{main.save();try{
   main.scale(canvas.width/W,canvas.height/H);render(t)
 }finally{main.restore()}}
}
