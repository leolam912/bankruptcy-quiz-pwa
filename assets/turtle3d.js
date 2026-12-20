/* ============================================================
   三隻屬性寵物 — true 3D pets (Three.js, procedural models)
   🌊 海洋小海龜 （水）: 龜蛋 → 小海龜 → 寶藏海龜 → 深海守護龜 → 龍龜
   🌿 森林小精靈 （草）: 種子精靈 → 幼苗精靈 → 花精靈 → 森林守護者 → 精靈女王
   🔥 小龍 （火）: 龍蛋 → 幼龍 → 飛龍 → 巨龍 → 傳說神龍
   Each pet is one procedural model whose five stages differ
   dramatically in silhouette, posture, size and colour. Lazy-loaded
   by index.html only when a 3D slot is on screen; the stage artwork
   (renders of these models) stays underneath as the no-WebGL
   fallback. Modes: hero (home card) and home (pet home) share the
   chosen pet's 3D habitat — ocean / forest / volcano — and the pet
   free-roams it (swims, walks or flies by stage): it picks a point,
   turns its whole body toward the move, then pauses to look around.
   Home also takes tap-to-move and drag-to-rotate. Battle (fighter,
   reacts to the battle CSS classes) and result stay fixed in place.
   The Turtle3D global name is kept from the turtle-only version.
   ============================================================ */
(function(){
"use strict";
if(window.Turtle3D) return;
var THREE = window.THREE;
if(!THREE){ window.Turtle3D = { failed:true }; return; }

var motion = "full";           /* full | simple | reduced */
var mounts = {};               /* mode -> mount */
var rafId = 0, lastT = 0;
var failed = false;

function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function lerp(a,b,t){ return a + (b - a) * t; }
function easeOut(t){ return 1 - Math.pow(1 - t, 3); }
function easeInOut(t){ return t < .5 ? 2*t*t : 1 - Math.pow(-2*t + 2, 2) / 2; }
function easeBack(t){ var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
function rand(a,b){ return a + Math.random() * (b - a); }
function angleLerp(a,b,t){
  var d = (b - a) % (Math.PI*2);
  if(d > Math.PI) d -= Math.PI*2;
  if(d < -Math.PI) d += Math.PI*2;
  return a + d * clamp(t, 0, 1);
}

/* ---------- canvas textures (shell scutes, egg spots, sprites) ---------- */
var texCache = {};
function makeCanvas(w,h){ var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

/* Colours follow the approved effect preview (v4.6.0): mint skin,
   teal patterned shell, cream belly; stage 4 turns deep sea-blue with
   coral, stage 5 royal blue with gold trim and glowing cyan runes. */
var STAGE_LOOK = [
  null,
  { skin:0xa8e6c0, skinD:0x6fc48e, belly:0xfdf0d2, muzzle:0xd8f4dc, shell:"#f6e3c2", scute:"#eed9ae", line:"#d9bd85", rim:0xe8cf9f, rimD:0xd9bd85 },
  { skin:0x9fe3b8, skinD:0x5cb887, belly:0xfdf0d2, muzzle:0xd2f2da, shell:"#35b598", scute:"#1f8a6e", line:"#14604c", rim:0x1f8a6e, rimD:0x14604c },
  { skin:0xa5e6b4, skinD:0x5cb887, belly:0xfdf0d2, muzzle:0xd8f4dc, shell:"#2fae8f", scute:"#1c8266", line:"#125c46", rim:0xe0aa3e, rimD:0xb9822a },
  { skin:0x7fd4b8, skinD:0x3f9e8a, belly:0xf6e7c2, muzzle:0xc2ecdc, shell:"#1f6f8f", scute:"#175a78", line:"#0f3f57", rim:0xe0aa3e, rimD:0x1d4e6e },
  { skin:0x6fd4b0, skinD:0x2f9e86, belly:0xf2e3ba, muzzle:0xb8ecd4, shell:"#1d4e9e", scute:"#173f82", line:"#c9a13e", rim:0xe0aa3e, rimD:0x173f82, glow:true, runes:true }
];

function shellTextures(stage){
  var key = "shell" + stage;
  if(texCache[key]) return texCache[key];
  var look = STAGE_LOOK[stage];
  var c = makeCanvas(512,512), g = c.getContext("2d");
  g.fillStyle = look.shell; g.fillRect(0,0,512,512);
  /* scute plates: offset rows of rounded hexagons */
  var rows = 5, cols = 5, w = 512/cols, h = 512/rows;
  for(var r = 0; r < rows; r++){
    for(var q = -1; q < cols + 1; q++){
      var cx = q*w + (r % 2 ? w/2 : 0), cy = r*h + h/2;
      g.beginPath();
      for(var k = 0; k < 6; k++){
        var a = Math.PI/3 * k + Math.PI/6;
        var px = cx + Math.cos(a)*w*0.47, py = cy + Math.sin(a)*h*0.47;
        if(k === 0) g.moveTo(px,py); else g.lineTo(px,py);
      }
      g.closePath();
      g.fillStyle = (r + q) % 2 ? look.scute : look.shell;
      g.fill();
      g.lineWidth = 6; g.strokeStyle = look.line; g.stroke();
      g.beginPath();
      g.ellipse(cx - w*0.13, cy - h*0.16, w*0.17, h*0.11, -0.5, 0, Math.PI*2);
      g.fillStyle = "rgba(255,255,255,.20)"; g.fill();
    }
  }
  var map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  var emissiveMap = null;
  if(look.glow){
    var ec = makeCanvas(512,512), eg = ec.getContext("2d");
    eg.fillStyle = "#000"; eg.fillRect(0,0,512,512);
    eg.strokeStyle = "#35e0ff"; eg.fillStyle = "#35e0ff";
    var spots = [[90,110],[250,70],[410,120],[150,260],[340,240],[460,320],[90,400],[260,420],[420,450],[200,170],[380,360]];
    /* angular rune glyphs (stage 5) / soft glow spots (stage 4) */
    var glyphs = [
      [[0,-26],[16,-6],[0,4],[-14,20]], [[-14,-22],[12,-14],[-2,2],[14,22]],
      [[0,-24],[0,24],[0,-4],[16,-16]], [[-16,-10],[14,-20],[2,6],[16,20],[-8,24]],
      [[-12,-24],[12,-24],[0,0],[12,24],[-12,24]]
    ];
    spots.forEach(function(s,i){
      if(look.runes && i % 2 === 0){
        var gl = glyphs[(i/2) % glyphs.length];
        eg.lineWidth = 7; eg.lineJoin = "round"; eg.lineCap = "round";
        eg.shadowColor = "#35e0ff"; eg.shadowBlur = 14;
        eg.beginPath();
        gl.forEach(function(p,j){
          if(j === 0) eg.moveTo(s[0] + p[0], s[1] + p[1]);
          else eg.lineTo(s[0] + p[0], s[1] + p[1]);
        });
        eg.stroke();
        eg.shadowBlur = 0;
      } else {
        eg.shadowColor = "#35e0ff"; eg.shadowBlur = look.runes ? 10 : 16;
        eg.beginPath(); eg.arc(s[0], s[1], look.runes ? 6 : 10, 0, Math.PI*2); eg.fill();
        eg.shadowBlur = 0;
      }
    });
    /* paint the same glow into the colour map so it reads in bright light */
    g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.9;
    g.drawImage(ec, 0, 0); g.restore();
    map.needsUpdate = true;
    emissiveMap = new THREE.CanvasTexture(ec);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  }
  texCache[key] = { map:map, emissiveMap:emissiveMap };
  return texCache[key];
}

function eggTexture(){
  if(texCache.egg) return texCache.egg;
  var c = makeCanvas(512,512), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,512);
  grad.addColorStop(0,"#fff6e6"); grad.addColorStop(1,"#f3dfba");
  g.fillStyle = grad; g.fillRect(0,0,512,512);
  var spots = [[80,120,30,"rgba(64,190,170,.75)"],[420,90,24,"rgba(255,140,175,.8)"],
    [150,330,34,"rgba(64,190,170,.65)"],[380,300,28,"rgba(255,180,90,.8)"],
    [260,180,20,"rgba(64,190,170,.7)"],[60,440,24,"rgba(255,140,175,.7)"],
    [460,450,32,"rgba(64,190,170,.65)"],[300,460,22,"rgba(255,180,90,.75)"]];
  spots.forEach(function(s){
    g.beginPath(); g.ellipse(s[0], s[1], s[2], s[2]*0.78, 0.4, 0, Math.PI*2);
    g.fillStyle = s[3]; g.fill();
  });
  /* hairline cracks */
  g.strokeStyle = "rgba(150,110,70,.65)"; g.lineWidth = 4; g.lineCap = "round";
  [[190,90],[330,140],[120,250]].forEach(function(p){
    g.beginPath(); g.moveTo(p[0], p[1]);
    g.lineTo(p[0] + 14, p[1] + 26); g.lineTo(p[0] - 6, p[1] + 48); g.lineTo(p[0] + 10, p[1] + 72);
    g.stroke();
  });
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.egg = tex;
  return tex;
}

function spriteTexture(){
  if(texCache.sprite) return texCache.sprite;
  var c = makeCanvas(64,64), g = c.getContext("2d");
  var grad = g.createRadialGradient(32,32,2,32,32,30);
  grad.addColorStop(0,"rgba(255,255,255,1)");
  grad.addColorStop(0.45,"rgba(255,255,255,.75)");
  grad.addColorStop(1,"rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0,0,64,64);
  texCache.sprite = new THREE.CanvasTexture(c);
  return texCache.sprite;
}

function shadowTexture(){
  if(texCache.shadow) return texCache.shadow;
  var c = makeCanvas(256,128), g = c.getContext("2d");
  var grad = g.createRadialGradient(128,64,6,128,64,124);
  grad.addColorStop(0,"rgba(0,0,0,.55)");
  grad.addColorStop(0.6,"rgba(0,0,0,.28)");
  grad.addColorStop(1,"rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.save(); g.translate(128,64); g.scale(1,0.5); g.translate(-128,-64);
  g.beginPath(); g.arc(128,64,124,0,Math.PI*2); g.fill(); g.restore();
  texCache.shadow = new THREE.CanvasTexture(c);
  return texCache.shadow;
}


function sandTexture(){
  if(texCache.sand) return texCache.sand;
  var c = makeCanvas(512,512), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,512);
  grad.addColorStop(0,"#f2dda6"); grad.addColorStop(1,"#dec084");
  g.fillStyle = grad; g.fillRect(0,0,512,512);
  for(var i = 0; i < 1100; i++){
    g.fillStyle = Math.random() < 0.5 ? "rgba(160,120,60,.20)" : "rgba(255,248,220,.35)";
    g.beginPath();
    g.arc(Math.random()*512, Math.random()*512, 1 + Math.random()*2.2, 0, Math.PI*2);
    g.fill();
  }
  /* caustic light ripples */
  g.strokeStyle = "rgba(255,255,255,.20)"; g.lineWidth = 5; g.lineCap = "round";
  for(var r = 0; r < 14; r++){
    var y0 = 24 + r*36 + Math.random()*14;
    g.beginPath();
    for(var x = -10; x <= 522; x += 26){
      var yy = y0 + Math.sin(x*0.045 + r*1.7) * 7;
      if(x === -10) g.moveTo(x, yy); else g.lineTo(x, yy);
    }
    g.stroke();
  }
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  texCache.sand = tex;
  return tex;
}
/* Purchasable ocean backgrounds (pet home + homepage stage).
   Each theme recolours water/fog/sand/props and adds its own set
   dressing; the default ocean is the original habitat. */
var BG_THEMES = {
  ocean:  { stops:["#c9f4ff","#5ec8e6","#1593bd","#075a80"], fog:0x0d6d94, sand:0xffffff,
            ray:0xeaffff, rayO:1, rock:0x6f87a0, weed:[0x2f9e63,0x3fae6a],
            coral:[0xff8fa8,0xff7a6e,0xb48ce8,0xffd166,0x2ec4a6,0xffa8c8], sil:"rgba(6,70,100,.34)" },
  coral:  { stops:["#d8fbff","#6fe3dd","#1db3b8","#0a6d84"], fog:0x0e7d8c, sand:0xfff3e0,
            ray:0xffffff, rayO:1.15, rock:0x8a7d9e, weed:[0x27ae7d,0x35c48d],
            coral:[0xff6b9d,0xff9f43,0xc56cf0,0xffd32a,0x1dd1a1,0xff7f9e], sil:"rgba(8,80,90,.32)" },
  deep:   { stops:["#2a5d8f","#173f6b","#0b2748","#04142a"], fog:0x071f3d, sand:0x8fa3b8,
            ray:0x9fd8ff, rayO:0.4, rock:0x3d4f66, weed:[0x1d6d5a,0x26806a],
            coral:[0x7d6fd0,0x4a7dd0,0x9d5fd0,0x3fa8c9,0x2ec4a6,0x6f8fd0], sil:"rgba(2,16,34,.5)" },
  wreck:  { stops:["#bfeaf2","#5fb3c9","#2b7d9c","#14425e"], fog:0x1a5d7d, sand:0xf2e2c0,
            ray:0xfff6d8, rayO:0.9, rock:0x5f7386, weed:[0x2a8a5f,0x379e6a],
            coral:[0xff9d8a,0xe88a6e,0xa88ad0,0xe8c96a,0x3fb8a6,0xffb3c8], sil:"rgba(10,50,74,.4)" },
  palace: { stops:["#d6f2ff","#7cc8e8","#3d9bc4","#1c5d8a"], fog:0x2b7da8, sand:0xfff0d0,
            ray:0xfff2c8, rayO:1.1, rock:0x7d8aa8, weed:[0x2f9e63,0x43b45f],
            coral:[0xff8fa8,0xffb35c,0xb48ce8,0xffd166,0x2ec4a6,0xffa8c8], sil:"rgba(16,70,110,.34)" }
};
function bgTheme(bg){ return BG_THEMES[bg] || BG_THEMES.ocean; }
/* Purchasable forest / volcano background variants (fairy / dragon),
   mirroring the ocean tiers and prices. Each recolours the backdrop,
   fog, canopy / lava, ground tint and ambient points. */
var HABITAT_VARIANTS = {
  blossom:{ stops:["#fff0f6","#ffd9e8","#f2a8c4","#a86a86"], fog:0xc98aa8, sil:"rgba(122,58,90,.4)",
            canopy:[0xf2a8c4,0xffc2dd,0xe88ab0,0xffd9e8], ground:0xf2d8e2, flower:[0xffffff,0xff8fb8,0xffd964,0xffc2dd], points:0xffb7d9, ray:0xffe0ee },
  firefly:{ stops:["#1d4a34","#123524","#0d2b1e","#04150d"], fog:0x0a2418, sil:"rgba(2,20,12,.55)",
            canopy:[0x1d5c3a,0x2e7d46,0x174a2e,0x35965a], ground:0x8aa892, flower:[0xffe66d,0xb7f2c8,0xffffff,0x9fe8ff], points:0xffe66d, ray:0xb7f2c8 },
  elder:{ stops:["#f2f8dc","#cfe8b8","#7aa85c","#33512a"], fog:0x4a6d3a, sil:"rgba(30,60,26,.45)",
          canopy:[0x5c8a3a,0x7aa84a,0x4a7030,0x8ab85c], ground:0xd8e2b8, flower:[0xffd964,0xffffff,0xf2a83b,0xcfe8b8], points:0xfff2b0, ray:0xfff6c8 },
  queen:{ stops:["#fff4fa","#ffe9f4","#c98ad8","#5c3578"], fog:0x7a4a96, sil:"rgba(58,30,82,.45)",
          canopy:[0xc98ad8,0xe8b7f2,0xa86ac4,0xffd9f2], ground:0xe8d8f2, flower:[0xffd964,0xff8fb8,0xffffff,0xc98ad8], points:0xffd9f2, ray:0xffe9f8 },
  ember:{ stops:["#3a2018","#6e3a26","#a85a2e","#2e1a12"], fog:0x4a2a1c, glow:"rgba(255,150,70,.75)",
          lava:0xff8a3a, crystal:0xffb35c, points:0xffb35c, ground:0xc4a892 },
  crystal:{ stops:["#1c1038","#3a2666","#6a3a96","#241238"], fog:0x2e1c4e, glow:"rgba(190,130,255,.7)",
            lava:0xb45cff, crystal:0xd8a8ff, points:0xd8a8ff, ground:0xa892c4 },
  obsidian:{ stops:["#101016","#26262f","#3f3f4e","#0a0a10"], fog:0x16161e, glow:"rgba(255,110,60,.55)",
             lava:0xff6a2a, crystal:0x8a8aa8, points:0xff9d6b, ground:0x6a6a78 },
  skyfire:{ stops:["#4a1630","#8a2a4a","#d86a3a","#571209"], fog:0x6e2a30, glow:"rgba(255,190,90,.85)",
            lava:0xffa53c, crystal:0xffd964, points:0xffd964, ground:0xd8a882 }
};
function isBgId(id){ return !!(BG_THEMES[id] || HABITAT_VARIANTS[id] || id === "forest" || id === "volcano"); }
function habitatVariant(bg){ return HABITAT_VARIANTS[bg] || null; }

function backdropTexture(bg){
  var key = "backdrop-" + (BG_THEMES[bg] ? bg : "ocean");
  if(texCache[key]) return texCache[key];
  var th = bgTheme(bg);
  var c = makeCanvas(512,256), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,256);
  grad.addColorStop(0,th.stops[0]); grad.addColorStop(0.34,th.stops[1]);
  grad.addColorStop(0.68,th.stops[2]); grad.addColorStop(1,th.stops[3]);
  g.fillStyle = grad; g.fillRect(0,0,512,256);
  for(var i = 0; i < 9; i++){
    var bx = 30 + i*58 + Math.random()*24;
    var bg = g.createRadialGradient(bx, 6, 4, bx, 6, 86);
    bg.addColorStop(0,"rgba(255,255,240,.5)"); bg.addColorStop(1,"rgba(255,255,240,0)");
    g.fillStyle = bg; g.fillRect(bx - 90, 0, 180, 120);
  }
  /* distant reef silhouettes for depth */
  g.fillStyle = th.sil;
  [[40,262,150,58],[205,266,190,74],[390,262,170,62],[512,266,140,80]].forEach(function(h){
    g.beginPath(); g.ellipse(h[0], h[1], h[2], h[3], 0, Math.PI, Math.PI*2); g.fill();
  });
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache[key] = tex;
  return tex;
}

/* ---------- material / geometry helpers ---------- */
function mat(color, rough, metal, extra){
  var m = new THREE.MeshStandardMaterial({
    color:color, roughness:rough == null ? 0.55 : rough, metalness:metal || 0
  });
  if(extra) for(var k in extra){
    if(k === "emissive") m.emissive.setHex(extra[k]);
    else m[k] = extra[k];
  }
  return m;
}
function add(parent, geo, material, x, y, z, sx, sy, sz){
  var mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x || 0, y || 0, z || 0);
  if(sx != null) mesh.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
function ball(parent, r, material, x, y, z, sx, sy, sz){
  return add(parent, new THREE.SphereGeometry(r, 36, 26), material, x, y, z, sx, sy, sz);
}
function cone(parent, r, h, material, x, y, z){
  return add(parent, new THREE.ConeGeometry(r, h, 22), material, x, y, z);
}
function cyl(parent, rT, rB, h, material, x, y, z){
  return add(parent, new THREE.CylinderGeometry(rT, rB, h, 24), material, x, y, z);
}
function torus(parent, r, tube, material, x, y, z, arc){
  return add(parent, new THREE.TorusGeometry(r, tube, 16, 40, arc || Math.PI*2), material, x, y, z);
}
function disposeGroup(group){
  group.traverse(function(o){
    if(o.geometry) o.geometry.dispose();
    if(o.material){
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function(m){ m.dispose(); }); /* shared canvas textures stay cached */
    }
  });
}

/* ---------- face (shared by egg + turtle head) ---------- */
function buildFace(parent, opt){
  /* big glossy brown eyes, pink blush, lashes — as in the effect preview */
  var eyeMat = mat(opt.eyeColor || 0x3a2113, 0.12, 0);
  var hiMat = new THREE.MeshBasicMaterial({ color:0xffffff });
  var cheekMat = opt.toy
    ? new THREE.MeshStandardMaterial({ color:0xffa8bc, roughness:0.7, metalness:0,
        transparent:true, opacity:0.88 })
    : mat(0xff9db0, 0.75, 0);
  var eyes = [];
  [-1,1].forEach(function(s){
    if(opt.closed){
      /* happy closed eyes: downward arcs (egg baby) */
      var arc = torus(parent, opt.eyeR*0.95, opt.eyeR*0.22, mat(0x5a4632, 0.6, 0),
        s*opt.eyeX, opt.eyeY, opt.eyeZ, Math.PI);
      arc.rotation.z = Math.PI;
      arc.castShadow = false;
      arc.userData.baseY = 1;
      eyes.push(arc);
    } else {
      var eye = ball(parent, opt.eyeR, eyeMat, s*opt.eyeX, opt.eyeY, opt.eyeZ, 0.92, 1.12, 0.7);
      if(opt.toy){
        /* coloured iris glow at the bottom of the eye + twin sparkle */
        ball(eye, opt.eyeR*0.62, mat(opt.iris || 0x8a5a2a, 0.2, 0,
          { emissive:opt.iris || 0x8a5a2a, emissiveIntensity:0.45 }),
          0, -opt.eyeR*0.42, opt.eyeR*0.52, 1, 0.78, 0.55).castShadow = false;
        ball(eye, opt.eyeR*0.42, hiMat, -opt.eyeR*0.34, opt.eyeR*0.46, opt.eyeR*0.8).castShadow = false;
        ball(eye, opt.eyeR*0.2, hiMat, opt.eyeR*0.4, -opt.eyeR*0.3, opt.eyeR*0.86).castShadow = false;
      } else {
        ball(eye, opt.eyeR*0.38, hiMat, -opt.eyeR*0.32, opt.eyeR*0.42, opt.eyeR*0.78).castShadow = false;
        ball(eye, opt.eyeR*0.19, hiMat, opt.eyeR*0.38, -opt.eyeR*0.36, opt.eyeR*0.82).castShadow = false;
        ball(eye, opt.eyeR*0.34, mat(0x8a5a2a, 0.25, 0), 0, -opt.eyeR*0.5, opt.eyeR*0.72, 1, 0.7, 0.5).castShadow = false;
      }
      eye.userData.baseY = 1.12;
      eyes.push(eye);
      if(opt.lashes){
        for(var li = 0; li < 3; li++){
          var lash = cone(parent, opt.eyeR*0.14, opt.eyeR*0.62, mat(0x2c1c10, 0.6, 0),
            s*(opt.eyeX + opt.eyeR*(0.55 + li*0.3)), opt.eyeY + opt.eyeR*(0.95 - li*0.28), opt.eyeZ + opt.eyeR*0.25);
          lash.rotation.z = s*(-0.7 - li*0.45);
          lash.castShadow = false;
        }
      }
    }
    var cheek = ball(parent, opt.eyeR*(opt.toy ? 1.32 : 1.45), cheekMat,
      s*opt.cheekX, opt.cheekY, opt.cheekZ, 1, 0.62, 0.38);
    cheek.castShadow = false;
  });
  var mouth;
  if(opt.open){
    /* open happy mouth with tongue (treasure turtle) */
    mouth = ball(parent, opt.mouthR, mat(0x7a3328, 0.55, 0), 0, opt.mouthY, opt.mouthZ, 1.15, 0.95, 0.45);
    ball(mouth, opt.mouthR*0.62, mat(0xff8fa5, 0.5, 0), 0, -opt.mouthR*0.42, opt.mouthR*0.55, 1, 0.55, 0.5).castShadow = false;
    mouth.castShadow = false;
  } else {
    mouth = torus(parent, opt.mouthR, opt.mouthR*0.2, mat(0x8a4a3a, 0.6, 0),
      0, opt.mouthY, opt.mouthZ, Math.PI);
    mouth.rotation.z = Math.PI;           /* lower arc = smile */
    mouth.rotation.x = -0.18;
    mouth.castShadow = false;
  }
  return { eyes:eyes, mouth:mouth };
}

/* ---------- coral branch cluster ---------- */
function coral(parent, x, y, z, color, s, lean){
  var g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.z = lean || 0;
  var m = mat(color, 0.65, 0);
  [[0,0.26,0,0],[0.14,0.2,0.05,0.55],[-0.14,0.18,-0.03,-0.6],[0.06,0.36,-0.08,0.25],
   [-0.06,0.32,0.09,-0.3],[0.18,0.3,-0.06,0.85]].forEach(function(b){
    var branch = cyl(g, 0.052, 0.09, 0.52, m, b[0], b[1], b[2]);
    branch.rotation.z = b[3];
    ball(g, 0.078, m, b[0] - Math.sin(b[3])*0.26, b[1] + Math.cos(b[3])*0.26, b[2]);
  });
  g.scale.setScalar(s || 1);
  parent.add(g);
  return g;
}

/* ---------- stage extras ---------- */
function goldCoin(parent, x, y, z, rx, rz){
  var gold = mat(0xf5b921, 0.32, 0.4);
  var coin = cyl(parent, 0.21, 0.21, 0.055, gold, x, y, z);
  coin.rotation.set(rx || 0, 0, rz || 0);
  var inner = cyl(coin, 0.145, 0.145, 0.062, mat(0xffd964, 0.26, 0.45), 0, 0, 0);
  inner.castShadow = false;
  return coin;
}
function shellPendant(parent, x, y, z, s, color){
  var p = ball(parent, 0.2, mat(color || 0xfff1e0, 0.4, 0.05), x, y, z, 1.05*s, 1.2*s, 0.45*s);
  for(var i = -2; i <= 2; i++){
    var ridge = cyl(p, 0.012, 0.012, 0.3, mat(0xe8c9a8, 0.5, 0), i*0.15, 0, 0.4);
    ridge.rotation.z = i*0.28;
    ridge.castShadow = false;
  }
  return p;
}

/* ---------- toy-like material shortcut (smooth vinyl figure) ---------- */
function toy(color, rough, metal, extra){
  return mat(color, rough == null ? 0.36 : rough, metal || 0, extra);
}
function starfishMesh(parent, x, y, z, color, rot, s){
  var star = new THREE.Shape();
  for(var i = 0; i < 10; i++){
    var a = i/10 * Math.PI*2 - Math.PI/2, rr = i % 2 ? 0.13 : 0.3;
    var px = Math.cos(a)*rr, py = Math.sin(a)*rr;
    if(i === 0) star.moveTo(px, py); else star.lineTo(px, py);
  }
  star.closePath();
  var sf = add(parent, new THREE.ExtrudeGeometry(star,
    { depth:0.09, bevelEnabled:true, bevelSize:0.04, bevelThickness:0.04 }),
    toy(color, 0.5, 0), x, y, z);
  sf.rotation.set(-Math.PI/2 + 0.3, 0, rot || 0);
  sf.scale.setScalar(s || 1);
  ball(sf, 0.045, toy(0xffe0b8, 0.5, 0), 0, 0, 0.14).castShadow = false;
  [[0.14,0.05],[-0.13,0.08],[0.02,-0.16]].forEach(function(p){
    ball(sf, 0.03, toy(0xfff3dd, 0.5, 0), p[0], p[1], 0.13).castShadow = false;
  });
  return sf;
}

/* ---------- 🌊 海洋小海龜 (water, v4.6.0 redesign) ----------
   Upright chibi toy turtle, following the approved effect preview:
   huge glossy eyes, pink blush, mint skin, cream belly and a rounded
   patterned shell worn like a backpack. Five stages read as five
   different characters: hatching egg waving from the shell, standing
   baby waving, sitting treasure turtle with pearls + coins, tall
   deep-sea guardian with coral + cape + anchor, and a dragon turtle
   with gold horns, white mane, whiskers and a glowing rune shell. */
function buildTurtle(stage){
  var look = STAGE_LOOK[stage];
  var refs = newRefs("turtle", stage);
  var body = refs.body;
  refs.retractScale = 0.5;
  refs.mouth = stage === 1 ? { x:0, y:0.3, z:0.72 } : { x:0, y:0.36, z:0.74 };
  var skin = toy(look.skin, 0.38), skinD = toy(look.skinD, 0.42);
  var bellyM = toy(look.belly, 0.46), muzzleM = toy(look.muzzle, 0.44);
  var shellTex = shellTextures(stage);
  var shellMat = new THREE.MeshStandardMaterial({
    map:shellTex.map, roughness:0.3, metalness:0.05,
    emissive:0xffffff, emissiveIntensity:shellTex.emissiveMap ? 0.6 : 0,
    emissiveMap:shellTex.emissiveMap || null
  });
  var rimM = toy(look.rim, stage >= 3 ? 0.28 : 0.38, stage >= 3 ? 0.38 : 0.05);
  var rimDM = toy(look.rimD, 0.4, 0.05);
  var goldM = toy(0xf5b921, 0.28, 0.45);

  function makeHead(x, y, z, r, opt){
    opt = opt || {};
    var head = new THREE.Group();
    head.position.set(x, y, z);
    body.add(head);
    refs.head = head;
    refs.headBase = { y:y, z:z };
    ball(head, r, skin, 0, 0, 0, 1.04, 0.97, 0.96);
    /* patterned shell-pattern crown, as in the preview */
    var cap = add(head, new THREE.SphereGeometry(r*1.015, 36, 18, 0, Math.PI*2, 0, 0.98),
      shellMat, 0, r*0.03, -r*0.04, 1.04, 0.97, 0.96);
    cap.rotation.x = -0.32;
    cap.castShadow = false;
    ball(head, r*0.6, muzzleM, 0, -r*0.4, r*0.6, 1.08, 0.74, 0.82).castShadow = false;
    var face = buildFace(head, { toy:true, eyeR:r*0.275, eyeX:r*0.47, eyeY:r*0.1,
      eyeZ:r*0.84, cheekX:r*0.7, cheekY:-r*0.36, cheekZ:r*0.68,
      mouthR:r*0.21, mouthY:-r*0.56, mouthZ:r*1.0,
      lashes:!!opt.lashes, open:!!opt.open, iris:opt.iris,
      eyeColor:opt.eyeColor || 0x2c1c10 });
    refs.eyes = face.eyes;
    [-1,1].forEach(function(s){
      ball(head, r*0.035, toy(0x4a6d52, 0.6, 0), s*r*0.13, -r*0.3, r*1.06).castShadow = false;
    });
    return head;
  }
  function shellBack(cx, cy, cz, s){
    var g = new THREE.Group();
    g.position.set(cx, cy, cz);
    g.rotation.x = 0.1;
    body.add(g);
    ball(g, 0.84*s, shellMat, 0, 0, -0.12*s, 1.18, 1.12, 0.62);
    var rim = torus(g, 0.86*s, 0.09*s, rimM, 0, 0, 0.06*s);
    rim.scale.set(1.02, 1.12, 1);
    /* marginal scutes around the rim */
    for(var i = 0; i < 16; i++){
      var a = i/16 * Math.PI*2;
      var seg = ball(g, 0.11*s, i % 2 ? rimDM : rimM,
        Math.cos(a)*0.88*s, Math.sin(a)*0.96*s, 0.08*s, 1, 1, 0.55);
      seg.rotation.z = a;
      seg.castShadow = false;
    }
    return g;
  }
  function arm(side, x, y, z, baseZ, ampZ, len, claw){
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    body.add(pivot);
    var flip = ball(pivot, 0.3, skin, side*0.1, -0.26*(len || 1), 0.02,
      0.58, 1.05*(len || 1), 0.44);
    flip.rotation.z = side*0.18;
    [[0.02,-0.12,0.09],[0.1,-0.34,0.075],[-0.06,-0.42,0.06]].forEach(function(sp){
      var spot = ball(pivot, sp[2]*0.8, skinD, side*(0.1 + sp[0]), sp[1]*(len || 1), 0.14,
        1, 1, 0.4);
      spot.castShadow = false;
    });
    if(claw) [-0.07,0,0.07].forEach(function(tx){
      var c = cone(pivot, 0.032, 0.13, toy(0xfff6e0, 0.4, 0),
        side*0.16 + tx, -0.56*(len || 1), 0.08);
      c.rotation.x = Math.PI - 0.3;
      c.castShadow = false;
    });
    limb(refs, pivot, side, true,
      { baseZ:baseZ, ampZ:ampZ, ampX:0.22, retract:0.35 });
    return pivot;
  }
  function leg(side, x, y, z, sitting, claw){
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    body.add(pivot);
    if(sitting){
      var thigh = ball(pivot, 0.3, skin, side*0.16, -0.1, 0.18, 0.8, 0.72, 1.15);
      thigh.rotation.y = side*0.5;
      var footS = ball(pivot, 0.24, skin, side*0.3, -0.2, 0.48, 0.95, 0.5, 1.25);
      footS.rotation.y = side*0.45;
      ball(pivot, 0.16, bellyM, side*0.3, -0.13, 0.52, 0.8, 0.32, 1.05).castShadow = false;
      [-0.09,0,0.09].forEach(function(tx){
        ball(pivot, 0.05, toy(0xfff6e0, 0.45, 0),
          side*0.3 + tx, -0.24, 0.74).castShadow = false;
      });
    } else {
      ball(pivot, 0.27, skin, side*0.05, -0.14, 0, 0.82, 1.05, 0.9);
      var foot = ball(pivot, 0.25, skin, side*0.06, -0.36, 0.14, 0.95, 0.48, 1.35);
      foot.castShadow = false;
      [-0.1,0,0.1].forEach(function(tx){
        if(claw){
          var c = cone(pivot, 0.04, 0.16, toy(0xfff6e0, 0.4, 0),
            side*0.06 + tx, -0.4, 0.44);
          c.rotation.x = Math.PI/2 - 0.2;
          c.castShadow = false;
        } else {
          ball(pivot, 0.052, toy(0xfff6e0, 0.45, 0),
            side*0.06 + tx, -0.42, 0.42).castShadow = false;
        }
      });
    }
    limb(refs, pivot, side, false,
      { baseZ:side*(sitting ? 0.34 : 0.1), ampZ:side*0.14, ampX:sitting ? 0.1 : 0.4,
        phase:(side > 0 ? 0 : Math.PI) + 0.4, retract:0.3 });
    return pivot;
  }
  function bellyGrooves(cy, cz, r){
    [-0.16,0.02,0.2].forEach(function(dy){
      var groove = torus(body, r*(1 - Math.abs(dy)*0.7), 0.016, toy(0xe3c184, 0.55, 0),
        0, cy + dy, cz);
      groove.rotation.x = Math.PI/2 - 0.5;
      groove.scale.set(1, 1.25, 1);
      groove.castShadow = false;
    });
  }
  function coinPile(x, z, n, s){
    for(var i = 0; i < n; i++){
      var pc = goldCoin(body, x + (i % 3 - 1)*0.17*s, -0.94 + Math.floor(i/3)*0.07,
        z + ((i*7) % 3 - 1)*0.1*s, 0.12*(i % 2), 0.3*i);
      pc.scale.setScalar(0.8);
    }
  }

  if(stage === 1){
    /* 龜蛋: baby hatching out of the bottom shell, waving, with the
       top shell fragment perched on its head like a hat */
    refs.egg = true;
    refs.bobAmp = 0.03;
    var pts = [];
    [[0.01,-0.96],[0.42,-0.92],[0.68,-0.72],[0.82,-0.4],[0.86,-0.08],[0.82,0.1],[0.74,0.16]]
      .forEach(function(p){ pts.push(new THREE.Vector2(p[0], p[1])); });
    var eggMat = new THREE.MeshStandardMaterial({ map:eggTexture(), roughness:0.38, metalness:0 });
    add(body, new THREE.LatheGeometry(pts, 44), eggMat, 0, 0, 0, 0.96, 1, 0.96);
    var shardM = toy(0xfdf3dd, 0.45, 0);
    for(var si = 0; si < 11; si++){
      var sa = si/11 * Math.PI*2;
      var shard = cone(body, 0.11, 0.24 + (si % 2)*0.12, shardM,
        Math.cos(sa)*0.78, 0.16 + (si % 2)*0.05, Math.sin(sa)*0.78);
      shard.rotation.set(Math.sin(sa)*0.35, 0, -Math.cos(sa)*0.35);
      shard.scale.z = 0.5;
      shard.castShadow = false;
    }
    /* little torso + cream belly inside the shell */
    ball(body, 0.42, skin, 0, 0.02, 0.08, 0.95, 1.05, 0.85);
    ball(body, 0.34, bellyM, 0, -0.02, 0.3, 0.85, 1.05, 0.7).castShadow = false;
    var head1 = makeHead(0, 0.52, 0.16, 0.47, { lashes:true, open:true, iris:0x1d6d8a });
    /* shell-cap hat, tilted */
    var hat = add(head1, new THREE.SphereGeometry(0.52, 36, 18, 0, Math.PI*2, 0, 1.25),
      eggMat, -0.06, 0.1, -0.06, 1, 0.92, 1);
    hat.rotation.z = 0.34;
    hat.rotation.x = -0.18;
    for(var hi = 0; hi < 7; hi++){
      var ha = hi/7 * Math.PI*2;
      var hshard = cone(head1, 0.07, 0.16, shardM,
        -0.06 + Math.cos(ha)*0.47, -0.08 + Math.sin(ha)*0.1, -0.06 + Math.sin(ha)*0.47);
      hshard.rotation.x = Math.PI;
      hshard.scale.z = 0.5;
      hshard.castShadow = false;
    }
    arm(-1, -0.4, 0.16, 0.34, -0.85, -0.2, 0.8, false);   /* gripping the rim */
    arm(1, 0.42, 0.22, 0.3, 2.35, 0.28, 0.85, false);     /* waving hello */
    leg(-1, -0.34, -0.62, 0.42, true, false);
    leg(1, 0.34, -0.62, 0.42, true, false);
    starfishMesh(body, 0.92, -0.9, 0.62, 0xff9d5c, 0.5, 1);
    starfishMesh(body, -0.95, -0.92, 0.5, 0xff8fa8, -0.4, 0.8);
    [[0.6,-0.98,0.85,0.09],[-0.4,-1.0,0.9,0.07],[0.1,-1.0,0.98,0.06]].forEach(function(pb){
      ball(body, pb[3], toy(0xcbb59a, 0.75, 0), pb[0], pb[1], pb[2], 1, 0.6, 1).castShadow = false;
    });
    [-0.9,-0.76].forEach(function(x,i){
      var weed = cone(body, 0.1, 0.8 - i*0.18, toy(0x3fae6a, 0.6, 0), x, -0.64 + i*0.08, -0.3 - i*0.1);
      weed.rotation.z = 0.2 - i*0.28;
      weed.scale.z = 0.45;
    });
    return refs;
  }

  /* stages 2–5: upright chibi body, shell worn behind */
  var P = [null, null,
    { headR:0.55, headY:0.54, bodyY:-0.36, shellS:0.94, shellY:0.02 },
    { headR:0.56, headY:0.5, bodyY:-0.44, shellS:1.0, shellY:-0.04 },
    { headR:0.53, headY:0.6, bodyY:-0.3, shellS:1.06, shellY:0.06 },
    { headR:0.54, headY:0.58, bodyY:-0.32, shellS:1.09, shellY:0.04 }][stage];
  var sitting = stage === 3;

  if(stage === 4){
    /* navy guardian cape flowing behind the shell */
    var cape = cone(body, 1.0, 1.75, toy(0x24509e, 0.55, 0.05), 0, -0.16, -0.58);
    cape.scale.set(1.32, 1, 0.42);
    cape.rotation.x = 0.32;
    var capeTrim = torus(body, 0.92, 0.035, goldM, 0, -0.92, -0.42);
    capeTrim.rotation.x = Math.PI/2 - 0.32;
    capeTrim.scale.set(1.12, 0.5, 1);
    capeTrim.castShadow = false;
  }
  shellBack(0, P.shellY + 0.06, -0.3, P.shellS);
  /* torso + cream belly */
  ball(body, 0.56, skin, 0, P.bodyY, -0.02, 0.98, 1.12, 0.88);
  ball(body, 0.47, bellyM, 0, P.bodyY - 0.04, 0.26, 0.88, 1.12, 0.72).castShadow = false;
  bellyGrooves(P.bodyY - 0.02, 0.3, 0.4);
  /* neck */
  cyl(body, 0.24, 0.32, 0.4, skin, 0, P.headY - P.headR*0.82, 0.06);

  var head = makeHead(0, P.headY, 0.14, P.headR, {
    lashes:stage !== 4, open:stage === 3 || stage === 2,
    iris:stage === 5 ? 0x1d5fd8 : 0x1d6d8a });

  /* arms + legs, pose differs per stage */
  if(stage === 2){
    arm(-1, -0.5, -0.12, 0.14, -0.55, -0.3, 1, false);
    arm(1, 0.5, -0.06, 0.16, 2.3, 0.3, 1, false);        /* waving */
    leg(-1, -0.3, -0.68, 0.06, false, false);
    leg(1, 0.3, -0.68, 0.06, false, false);
  } else if(stage === 3){
    arm(-1, -0.52, -0.2, 0.2, -0.7, -0.22, 1, false);
    var raised = arm(1, 0.52, -0.14, 0.2, 1.85, 0.18, 1, false);
    var held = goldCoin(raised, 0.3, -0.62, 0.14, Math.PI/2 - 0.25, 0.2);
    held.scale.setScalar(1.05);
    leg(-1, -0.34, -0.66, 0.1, true, false);
    leg(1, 0.34, -0.66, 0.1, true, false);
  } else if(stage === 4){
    arm(-1, -0.54, -0.06, 0.14, -0.42, -0.2, 1.12, true);
    arm(1, 0.54, -0.06, 0.14, 0.42, 0.2, 1.12, true);
    leg(-1, -0.32, -0.62, 0.06, false, true);
    leg(1, 0.32, -0.62, 0.06, false, true);
  } else {
    arm(-1, -0.54, -0.1, 0.16, -0.6, -0.22, 1.05, true);
    arm(1, 0.54, -0.1, 0.16, 0.6, 0.22, 1.05, true);
    leg(-1, -0.32, -0.64, 0.08, false, true);
    leg(1, 0.32, -0.64, 0.08, false, true);
  }

  /* tail */
  var tail = new THREE.Group();
  tail.position.set(0, P.bodyY - 0.34, -0.5);
  body.add(tail);
  refs.tail = tail;
  if(stage === 5){
    /* flowing dragon tail curling round the side to a blue flame */
    [[0.1,-0.05,-0.3,0.2],[0.42,-0.18,-0.42,0.17],[0.74,-0.24,-0.3,0.14],
     [0.98,-0.12,0.06,0.115],[1.06,0.14,0.38,0.09]].forEach(function(tp,i){
      ball(tail, tp[3], i % 2 ? skinD : skin, tp[0], tp[1], tp[2]).castShadow = false;
      var fin = cone(tail, 0.09, 0.3, toy(0x7dd8f5, 0.35, 0.05,
        { emissive:0x1499c8, emissiveIntensity:0.9 }), tp[0], tp[1] + tp[3] + 0.08, tp[2] - 0.05);
      fin.rotation.x = -0.55;
      fin.scale.z = 0.35;
      fin.castShadow = false;
    });
    var tflame = flameGroup(tail, 1.08, 0.3, 0.44, 0.9,
      [0x2fb9ff, 0x6fe3ff, 0xe8fbff], 0x4fd8ff);
    refs.flames.push(tflame);
    refs.flame = tflame.g; refs.flameLight = tflame.light;
  } else {
    var tailMesh = cone(tail, 0.15, 0.5, skinD, 0, -0.06, -0.24);
    tailMesh.rotation.x = -Math.PI/2 - 0.45;
  }

  /* ---- stage dressing ---- */
  if(stage === 3){
    /* pearl necklace + big pearl pendant */
    var pearlM = toy(0xfff6ec, 0.16, 0.25);
    for(var pi = 0; pi < 13; pi++){
      var pa = Math.PI*(0.06 + pi/12*0.88);
      ball(body, 0.062, pearlM, Math.cos(pa)*0.4, 0.08 - Math.sin(pa)*0.34,
        0.34 + Math.sin(pa)*0.3).castShadow = false;
    }
    ball(body, 0.13, pearlM, 0, -0.34, 0.66).castShadow = false;
    ball(body, 0.05, toy(0xffffff, 0.1, 0.3), -0.04, -0.29, 0.76).castShadow = false;
    /* treasure chest at its side + coin piles all round */
    var chest = new THREE.Group();
    chest.position.set(-0.95, -0.8, 0.42);
    chest.scale.setScalar(1.15);
    chest.rotation.y = 0.5;
    body.add(chest);
    var woodM = toy(0x8a5a34, 0.55, 0), woodD = toy(0x6e4525, 0.6, 0);
    add(chest, new THREE.BoxGeometry(0.62, 0.36, 0.44), woodM, 0, 0, 0);
    var lid = cyl(chest, 0.23, 0.23, 0.62, woodD, 0, 0.2, -0.02);
    lid.rotation.z = Math.PI/2;
    lid.scale.set(1, 1, 0.95);
    [-0.2,0.2].forEach(function(bx){
      add(chest, new THREE.BoxGeometry(0.09, 0.42, 0.47), goldM, bx, 0.04, 0).castShadow = false;
    });
    add(chest, new THREE.BoxGeometry(0.14, 0.18, 0.06), goldM, 0, 0.08, 0.24).castShadow = false;
    ball(chest, 0.09, pearlM, 0.12, 0.34, 0.08).castShadow = false;
    goldCoin(chest, -0.14, 0.36, 0.1, 0.4, 0.6);
    coinPile(0.92, 0.72, 7, 0.85);
    coinPile(-0.42, 0.95, 5, 0.8);
    coinPile(0.45, 0.98, 4, 0.75);
    goldCoin(body, 0.95, -0.6, 0.1, 1.2, 0.4);
    coral(body, -0.92, -0.95, -0.3, 0xff8fa8, 0.8, 0.4);
    starfishMesh(body, 1.0, -0.92, 0.55, 0xff9d5c, 0.4, 0.85);
  }
  if(stage === 4){
    /* coral garden growing on the shell + starfish badge */
    coral(body, 0.58, 0.6, -0.58, 0xff7a9e, 0.95, -0.35);
    coral(body, 0.84, 0.3, -0.5, 0xff9d5c, 0.75, -0.6);
    coral(body, -0.68, 0.48, -0.56, 0xb48ce8, 0.72, 0.45);
    coral(body, 0.14, 0.84, -0.62, 0xff8fa8, 0.68, -0.1);
    starfishMesh(body, -0.55, 0.28, -0.18, 0x7dd3fc, 0.3, 0.75);
    shellPendant(body, 0.66, -0.32, -0.2, 0.8, 0xffe3c2);
    /* gold chain + anchor pendant */
    var chain = torus(body, 0.36, 0.028, goldM, 0, 0.16, 0.34);
    chain.rotation.x = 1.2;
    chain.castShadow = false;
    var anchor = new THREE.Group();
    anchor.position.set(0, -0.3, 0.68);
    anchor.rotation.x = -0.1;
    body.add(anchor);
    torus(anchor, 0.075, 0.026, goldM, 0, 0.3, 0);
    cyl(anchor, 0.032, 0.032, 0.52, goldM, 0, 0, 0);
    var cross = cyl(anchor, 0.026, 0.026, 0.34, goldM, 0, 0.15, 0);
    cross.rotation.z = Math.PI/2;
    [-1,1].forEach(function(s){
      var fluke = cone(anchor, 0.085, 0.24, goldM, s*0.19, -0.21, 0);
      fluke.rotation.z = s*2.25;
      var aarm = cyl(anchor, 0.028, 0.028, 0.3, goldM, s*0.11, -0.26, 0);
      aarm.rotation.z = Math.PI/2 - s*0.5;
      ball(body, 0.055, toy(0x35c8e8, 0.2, 0.3,
        { emissive:0x0e6d8a, emissiveIntensity:0.9 }), s*0.3, 0.02, 0.62).castShadow = false;
    });
    coral(body, -0.95, -0.95, 0.3, 0xff8fa8, 0.9, 0.45);
    coral(body, 0.98, -0.95, 0.2, 0x4ecf8a, 0.8, -0.5);
  }
  if(stage === 5){
    /* dragon turtle: gold horns, ice-white mane, long whiskers */
    var maneM = toy(0xbfe9ff, 0.4, 0.05, { emissive:0x2ba8cc, emissiveIntensity:0.35 });
    [-1,1].forEach(function(s){
      var horn = cone(head, 0.12, 0.72, goldM, s*0.32, 0.56, -0.12);
      horn.rotation.set(-0.55, 0, s*-0.38);
      var hornTip = cone(head, 0.075, 0.42, goldM, s*0.46, 0.82, -0.32);
      hornTip.rotation.set(-0.95, 0, s*-0.5);
      /* mane spikes fanning behind the cheeks */
      [0.34,0.08,-0.18].forEach(function(my,i){
        var mane = cone(head, 0.1, 0.5 - i*0.07, maneM, s*(0.44 + i*0.04), my, -0.3);
        mane.rotation.set(-0.5, 0, s*-0.85);
        mane.scale.z = 0.4;
        mane.castShadow = false;
      });
      var curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(s*0.18, -0.24, 0.52),
        new THREE.Vector3(s*0.68, -0.4, 0.62),
        new THREE.Vector3(s*0.88, -0.08, 0.32),
        new THREE.Vector3(s*0.78, 0.28, 0.08));
      var whisker = add(head, new THREE.TubeGeometry(curve, 24, 0.026, 8),
        toy(0xe8fbff, 0.3, 0, { emissive:0x2ba8cc, emissiveIntensity:0.9 }), 0, 0, 0);
      whisker.castShadow = false;
      swayPart(refs, whisker, "z", 0.05, 2.1, s);
    });
    /* centre mane crest */
    [[0.56,0.06,0.52],[0.5,-0.22,0.44],[0.42,-0.46,0.36]].forEach(function(sp){
      var crest = cone(head, 0.11, sp[2], maneM, 0, sp[0], sp[1]);
      crest.rotation.x = -0.5;
      crest.scale.z = 0.4;
      crest.castShadow = false;
    });
    /* gold collar + blue gem */
    var collar = torus(body, 0.38, 0.05, goldM, 0, 0.14, 0.3);
    collar.rotation.x = 1.2;
    collar.castShadow = false;
    var gem = add(body, new THREE.OctahedronGeometry(0.13),
      toy(0x35b6ff, 0.18, 0.25, { emissive:0x0e7dc8, emissiveIntensity:1.1 }),
      0, -0.26, 0.68);
    gem.scale.y = 1.45;
    gem.castShadow = false;
    refs.flames.push({ g:gem, light:null, crystal:true });
    coral(body, -0.95, -0.95, 0.25, 0xff8fa8, 0.85, 0.45);
    starfishMesh(body, -0.85, -0.92, 0.62, 0xff9d5c, -0.3, 0.8);
  }
  if(stage === 2){
    starfishMesh(body, 0.88, -0.92, 0.5, 0xff9d5c, 0.45, 0.85);
    coral(body, -0.9, -0.95, 0.1, 0xff8fa8, 0.75, 0.45);
    [-0.78,0.82].forEach(function(x,i){
      var weed = cone(body, 0.09, 0.62, toy(0x3fae6a, 0.6, 0), x, -0.72, -0.35);
      weed.rotation.z = i ? -0.25 : 0.25;
      weed.scale.z = 0.45;
    });
  }
  return refs;
}

/* ---------- the three elemental pets ----------
   turtle （水） swims, fairy （草） walks then flies, dragon （火） walks
   then flies. Ground stages roam along the habitat floor; the rest
   swim/fly through the air/water column. Stage scale gaps are wide
   on purpose: evolution must read as a different creature. */
var PET_CFG = {
  turtle: { ground:[1], stageScale:[0.8,0.87,0.96,1.05,1.17],
    spray:{ color:0xbff3ff, gravity:3.1, speed:1, vy:1 },
    sparkle:0xaef2c0, shield:[0x7dd3fc,0x38bdf8], evo:0xffd964,
    ambient:{ color:0xd8f6ff, size:0.14, opacity:0.55, additive:false, rise:1, sway:0.07 },
    puff:{ color:0xe8fbff, vy:1, drift:1 },
    light:{ hemiSky:0xeaf7ff, hemiGround:0x3a6d4f, key:0xfff2d8, rim:0x7fe3f2 } },
  fairy: { ground:[1,2,4], stageScale:[0.68,0.8,0.92,1.02,1.14],
    spray:{ color:0xffb7d9, gravity:0.55, speed:0.82, vy:1.25 },
    sparkle:0xb8f7a8, shield:[0xa7f3b8,0x4ade80], evo:0xaef29a,
    ambient:{ color:0xfff2a8, size:0.11, opacity:0.85, additive:true, rise:0.32, sway:0.22 },
    puff:{ color:0xffd3e8, vy:0.55, drift:0.6 },
    light:{ hemiSky:0xf2ffe8, hemiGround:0x2e5d33, key:0xfff6d8, rim:0xa8e8a0 } },
  dragon: { ground:[1,2,4], stageScale:[0.78,0.84,0.94,1.06,1.16],
    spray:{ color:0xffa53c, gravity:0.9, speed:1.12, vy:0.55 },
    sparkle:0xffd9a0, shield:[0xffc98a,0xff8a3c], evo:0xffb35c,
    ambient:{ color:0xffb35c, size:0.1, opacity:0.9, additive:true, rise:1.5, sway:0.13 },
    puff:{ color:0xffc9a0, vy:1.15, drift:0.8 },
    light:{ hemiSky:0xffe8d8, hemiGround:0x4a2418, key:0xffe0b8, rim:0xff9d5c } }
};
function petCfg(pet){ return PET_CFG[pet] || PET_CFG.turtle; }
function stageScale(pet, stage){ return petCfg(pet).stageScale[clamp(stage || 1, 1, 5) - 1]; }
function isGround(pet, stage){ return petCfg(pet).ground.indexOf(stage) >= 0; }
function newRefs(pet, stage){
  var root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  return { pet:pet, stage:stage, root:root, body:body, eyes:[], flippers:[],
           wings:[], swayParts:[], flames:[], head:null, headBase:null,
           tail:null, flame:null, flameLight:null, egg:false,
           bobAmp:0.055, hoverY:0, retractScale:1,
           mouth:{ x:0, y:0.55, z:1.0 } };
}
function limb(refs, pivot, side, front, opt){
  opt = opt || {};
  refs.flippers.push({ pivot:pivot, side:side, front:front,
    baseZ:opt.baseZ != null ? opt.baseZ : side*0.16,
    baseX:opt.baseX || 0,
    ampZ:opt.ampZ != null ? opt.ampZ : side*0.4,
    ampX:opt.ampX != null ? opt.ampX : 0.3,
    phase:opt.phase != null ? opt.phase : (front ? 0 : Math.PI) + (side > 0 ? 0.35 : 0),
    retract:opt.retract || 0 });
  return pivot;
}
function wing(refs, pivot, side, base, amp, speed){
  refs.wings.push({ pivot:pivot, side:side, base:base, amp:amp,
                    speed:speed || 7, phase:side > 0 ? 0 : 0.12 });
  return pivot;
}
function swayPart(refs, obj, axis, amp, speed, phase){
  refs.swayParts.push({ obj:obj, axis:axis, base:obj.rotation[axis],
                        amp:amp, speed:speed || 2, phase:phase || 0 });
}

/* ---------- shared creature parts ---------- */
function leafMesh(parent, len, wid, color, x, y, z){
  var s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(wid, len*0.45, 0, len);
  s.quadraticCurveTo(-wid, len*0.45, 0, 0);
  var m = add(parent, new THREE.ShapeGeometry(s, 10),
    new THREE.MeshStandardMaterial({ color:color, roughness:0.6, metalness:0,
      side:THREE.DoubleSide }), x, y, z);
  var vein = cyl(m, 0.012, 0.012, len*0.92, mat(0x2e7d46, 0.6, 0), 0, len*0.46, 0.006);
  vein.castShadow = false;
  return m;
}
function petalMesh(parent, len, wid, color, x, y, z, opacity){
  var s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(wid, len*0.4, 0, len);
  s.quadraticCurveTo(-wid, len*0.4, 0, 0);
  return add(parent, new THREE.ShapeGeometry(s, 10),
    new THREE.MeshStandardMaterial({ color:color, roughness:0.45, metalness:0,
      side:THREE.DoubleSide, transparent:opacity != null, opacity:opacity == null ? 1 : opacity,
      depthWrite:opacity == null }), x, y, z);
}
/* Wing membrane extending +x from its pivot (mirror with scale.x=-1).
   kind: fairy (rounded lobes) | dragon (bat scallops) | crystal (shards) */
function wingMesh(parent, kind, len, color, opacity, edgeColor){
  var s = new THREE.Shape();
  if(kind === "dragon"){
    s.moveTo(0, 0);
    s.quadraticCurveTo(len*0.5, len*0.55, len, len*0.6);
    s.quadraticCurveTo(len*0.84, len*0.16, len*0.7, len*0.2);
    s.quadraticCurveTo(len*0.62, -len*0.12, len*0.47, -len*0.06);
    s.quadraticCurveTo(len*0.37, -len*0.36, len*0.2, -len*0.24);
    s.quadraticCurveTo(len*0.08, -len*0.42, 0, -len*0.26);
    s.closePath();
  } else if(kind === "crystal"){
    s.moveTo(0, 0);
    s.lineTo(len*0.42, len*0.58); s.lineTo(len*0.56, len*0.24);
    s.lineTo(len, len*0.46); s.lineTo(len*0.8, len*0.02);
    s.lineTo(len*0.9, -len*0.34); s.lineTo(len*0.48, -len*0.16);
    s.lineTo(len*0.38, -len*0.44); s.lineTo(0, -len*0.22);
    s.closePath();
  } else {
    s.moveTo(0, 0);
    s.quadraticCurveTo(len*0.5, len*0.85, len*0.95, len*0.72);
    s.quadraticCurveTo(len*1.05, len*0.3, len*0.72, len*0.16);
    s.quadraticCurveTo(len*0.95, -len*0.28, len*0.62, -len*0.42);
    s.quadraticCurveTo(len*0.3, -len*0.4, 0, -len*0.14);
    s.closePath();
  }
  var m = add(parent, new THREE.ShapeGeometry(s, 12),
    new THREE.MeshStandardMaterial({ color:color, roughness:0.35, metalness:0.05,
      side:THREE.DoubleSide, transparent:true, opacity:opacity,
      depthWrite:false, emissive:color, emissiveIntensity:kind === "crystal" ? 0.55 : 0.18 }), 0, 0, 0);
  m.castShadow = false;
  m.renderOrder = 3;
  if(edgeColor){
    /* leading-edge bone */
    var bone = cyl(parent, 0.028, 0.045, len*0.88, mat(edgeColor, 0.5, 0.05),
      len*0.4, len*0.26, 0.01);
    bone.rotation.z = -1.12;
    bone.castShadow = false;
  }
  return m;
}
function flameGroup(parent, x, y, z, s, cols, lightColor){
  var g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  (cols || [0xff7a2a, 0xffb35c, 0xfff0b8]).forEach(function(col, i){
    var f = cone(g, (0.2 - i*0.05)*s, (0.72 - i*0.14)*s,
      new THREE.MeshBasicMaterial({ color:col, transparent:true, opacity:0.78 - i*0.13,
        blending:THREE.AdditiveBlending, depthWrite:false }),
      (i - 1)*0.05*s, (0.16 + i*0.05)*s, -i*0.03*s);
    f.rotation.z = (i - 1)*0.16;
    f.castShadow = false;
    f.renderOrder = 4;
  });
  var light = null;
  if(lightColor){
    light = new THREE.PointLight(lightColor, 3.4, 4, 2);
    light.position.set(0, 0.25*s, 0.15);
    g.add(light);
  }
  return { g:g, light:light };
}
function flower(parent, x, y, z, s, petalColor, centerColor){
  var g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  for(var i = 0; i < 5; i++){
    var a = i/5 * Math.PI*2;
    var p = ball(g, 0.09*s, mat(petalColor, 0.55, 0),
      Math.cos(a)*0.11*s, Math.sin(a)*0.11*s, 0, 1, 1, 0.45);
    p.castShadow = false;
  }
  ball(g, 0.07*s, mat(centerColor || 0xffd964, 0.5, 0), 0, 0, 0.04*s).castShadow = false;
  return g;
}
function sprout(refs, parent, x, y, z, s){
  var g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  var stem = cyl(g, 0.03*s, 0.045*s, 0.34*s, mat(0x3f9e4d, 0.6, 0), 0, 0.15*s, 0);
  stem.castShadow = false;
  [-1,1].forEach(function(sd){
    var leaf = leafMesh(g, 0.34*s, 0.15*s, sd > 0 ? 0x4cb85c : 0x63c96e, 0, 0.3*s, 0);
    leaf.rotation.z = sd*-0.95;
    leaf.rotation.y = sd*0.3;
  });
  swayPart(refs, g, "z", 0.14, 2.2, 0);
  return g;
}
function spotsOn(parent, list, color, rough){
  list.forEach(function(sp){
    var m = ball(parent, sp[3], mat(color, rough || 0.6, 0), sp[0], sp[1], sp[2], 1, 0.45, 1);
    m.castShadow = false;
  });
}

/* ---------- 🌿 森林小精靈 (grass): seed → seedling → flower fairy →
   forest guardian → fairy queen. Silhouette, posture and colour all
   change per stage: no limbs, then walking, then flying, then a tall
   grounded guardian, then a floating queen with huge butterfly wings. */
function buildFairy(stage){
  var refs = newRefs("fairy", stage);
  var body = refs.body;
  refs.retractScale = 0.45;
  var skin = mat(0xffe3c8, 0.55, 0);
  var leafD = mat(0x2e7d46, 0.62, 0), leafM = mat(0x43b45f, 0.6, 0);
  var bark = mat(0x7a5230, 0.8, 0), barkD = mat(0x5b3d22, 0.85, 0);

  if(stage === 1){
    /* 種子精靈: a tiny seed asleep in a soil mound, one sprout, no limbs */
    refs.egg = true;
    refs.mouth = { x:0, y:-0.28, z:0.55 };
    var soil = ball(body, 0.98, mat(0x6b4a2f, 0.95, 0), 0, -0.82, 0, 1.05, 0.34, 0.92);
    soil.castShadow = false;
    ball(body, 0.8, mat(0x7d5a38, 0.95, 0), 0, -0.74, 0.08, 1, 0.3, 0.88).castShadow = false;
    [[-0.72,-0.62,0.42,0.11],[0.78,-0.66,0.3,0.09],[0.45,-0.6,0.62,0.07],[-0.4,-0.58,0.66,0.06]]
      .forEach(function(p){ ball(body, p[3], mat(0x9a8a76, 0.85, 0), p[0], p[1], p[2], 1, 0.65, 1).castShadow = false; });
    /* grass blades + tiny mushrooms around the mound */
    [[-0.85,0.1],[0.88,-0.05],[-0.6,0.55],[0.62,0.5]].forEach(function(p, i){
      var blade = leafMesh(body, 0.34, 0.07, i % 2 ? 0x43b45f : 0x2e9e57, p[0], -0.72, p[1]);
      blade.rotation.z = (i % 2 ? -1 : 1)*0.35;
      swayPart(refs, blade, "z", 0.1, 2.4, i*1.3);
    });
    [[-0.92,0.48],[0.95,0.42]].forEach(function(p){
      cyl(body, 0.05, 0.07, 0.16, mat(0xfdf3dd, 0.7, 0), p[0], -0.66, p[1]).castShadow = false;
      var cap = ball(body, 0.13, mat(0xe86a5e, 0.55, 0), p[0], -0.56, p[1], 1, 0.62, 1);
      cap.castShadow = false;
      ball(cap, 0.035, mat(0xffffff, 0.6, 0), 0.4, 0.55, 0.6).castShadow = false;
      ball(cap, 0.028, mat(0xffffff, 0.6, 0), -0.45, 0.5, 0.35).castShadow = false;
    });
    var seed = ball(body, 0.56, mat(0xc9a86a, 0.62, 0), 0, -0.16, 0.05, 0.96, 1.06, 0.92);
    spotsOn(body, [[-0.3,0.28,0.42,0.07],[0.34,0.14,0.4,0.06],[0.1,0.42,0.36,0.055],[-0.42,-0.3,0.34,0.06]],
      0xa9854f);
    /* hairline crack across the seed shell */
    var crack = torus(body, 0.3, 0.016, mat(0x8a6a3e, 0.7, 0), 0.16, 0.3, 0.44, Math.PI*0.8);
    crack.rotation.set(0.5, 0.3, 2.4);
    crack.castShadow = false;
    var face = buildFace(body, { eyeR:0.075, eyeX:0.19, eyeY:-0.08, eyeZ:0.53,
      cheekX:0.33, cheekY:-0.26, cheekZ:0.46, mouthR:0.055, mouthY:-0.24, mouthZ:0.56,
      eyeColor:0x3a2a18 });
    refs.eyes = face.eyes;
    sprout(refs, body, 0, 0.4, 0.02, 1.15);
    body.rotation.y = -0.1;
    return refs;
  }

  if(stage === 2){
    /* 幼苗精靈: seedling with leaf arms, root feet — it walks */
    refs.mouth = { x:0, y:0.28, z:0.52 };
    refs.bobAmp = 0.03;
    /* root legs */
    [-1,1].forEach(function(s){
      var hip = new THREE.Group();
      hip.position.set(s*0.2, -0.52, 0);
      body.add(hip);
      var leg = cyl(hip, 0.09, 0.07, 0.42, mat(0x5da866, 0.62, 0), 0, -0.2, 0);
      leg.rotation.z = s*0.1;
      for(var tI = -1; tI <= 1; tI++){
        var toe = cone(hip, 0.045, 0.26, bark, tI*0.09, -0.46, 0.1);
        toe.rotation.x = Math.PI/2 - 0.25;
        toe.rotation.z = tI*0.5;
      }
      limb(refs, hip, s, false, { baseZ:s*0.06, ampZ:s*0.05, ampX:0.6,
        phase:s > 0 ? 0 : Math.PI });
    });
    /* seed body + belly */
    ball(body, 0.42, mat(0xc9a86a, 0.62, 0), 0, -0.28, 0, 0.92, 1.05, 0.88);
    ball(body, 0.3, mat(0xe8d3a0, 0.62, 0), 0, -0.34, 0.2, 0.85, 1, 0.62).castShadow = false;
    spotsOn(body, [[-0.26,-0.05,0.3,0.055],[0.28,-0.42,0.28,0.05]], 0xa9854f);
    /* leaf arms */
    [-1,1].forEach(function(s){
      var sh = new THREE.Group();
      sh.position.set(s*0.36, -0.08, 0.02);
      body.add(sh);
      cyl(sh, 0.05, 0.045, 0.3, mat(0x5da866, 0.62, 0), s*0.13, -0.06, 0).rotation.z = s*1.15;
      var hand = leafMesh(sh, 0.42, 0.17, s > 0 ? 0x43b45f : 0x35a852, s*0.26, -0.14, 0);
      hand.rotation.z = s*-1.85;
      hand.rotation.y = s*0.25;
      limb(refs, sh, s, true, { baseZ:s*0.15, ampZ:s*0.22, ampX:0.5,
        phase:s > 0 ? Math.PI : 0 });
    });
    /* big round head with leaf cap + sprout */
    var head = new THREE.Group();
    head.position.set(0, 0.34, 0.02);
    body.add(head);
    refs.head = head; refs.headBase = { y:0.34, z:0.02 };
    ball(head, 0.48, mat(0xd8b878, 0.6, 0), 0, 0.1, 0, 1, 0.96, 0.94);
    var capTop = ball(head, 0.5, leafM, 0, 0.3, -0.04, 1.02, 0.62, 0.98);
    capTop.rotation.x = -0.22;
    [-1,1].forEach(function(s){
      var sideLeaf = leafMesh(head, 0.4, 0.16, 0x2e9e57, s*0.42, 0.34, -0.02);
      sideLeaf.rotation.z = s*-2.2;
      sideLeaf.rotation.y = s*0.4;
    });
    var face2 = buildFace(head, { eyeR:0.095, eyeX:0.19, eyeY:0.08, eyeZ:0.42,
      cheekX:0.34, cheekY:-0.1, cheekZ:0.36, mouthR:0.07, mouthY:-0.08, mouthZ:0.46,
      eyeColor:0x2e4a1e });
    refs.eyes = face2.eyes;
    sprout(refs, head, 0, 0.56, -0.02, 1);
    return refs;
  }

  if(stage === 3){
    /* 花精靈: humanoid pink flower fairy, wings — she flies */
    refs.mouth = { x:0, y:0.52, z:0.44 };
    refs.bobAmp = 0.095; refs.hoverY = 0.14;
    var pink = mat(0xff9ec4, 0.55, 0), pinkD = mat(0xf26fae, 0.55, 0);
    /* legs dangling under the dress */
    [-1,1].forEach(function(s){
      var hip = new THREE.Group();
      hip.position.set(s*0.16, -0.42, 0.05);
      body.add(hip);
      cyl(hip, 0.075, 0.06, 0.44, skin, 0, -0.2, 0);
      var shoe = ball(hip, 0.1, pinkD, 0, -0.45, 0.06, 0.85, 0.6, 1.25);
      shoe.castShadow = false;
      limb(refs, hip, s, false, { baseZ:s*0.1, ampZ:s*0.08, ampX:0.34,
        phase:s > 0 ? 0.6 : Math.PI + 0.6 });
    });
    /* petal dress: layered cones + petal hem */
    var dress = cone(body, 0.58, 1.0, pink, 0, -0.08, 0);
    dress.rotation.x = Math.PI;
    dress.scale.z = 0.88;
    var dress2 = cone(body, 0.44, 0.72, mat(0xffb7d9, 0.55, 0), 0, 0.02, 0.02);
    dress2.rotation.x = Math.PI;
    dress2.scale.z = 0.88;
    for(var pi = 0; pi < 9; pi++){
      var pa = pi/9 * Math.PI*2;
      var petal = ball(body, 0.17, pi % 2 ? pinkD : pink,
        Math.cos(pa)*0.5, -0.56, Math.sin(pa)*0.44, 1, 0.55, 1);
      petal.rotation.y = -pa;
      petal.castShadow = false;
    }
    cyl(body, 0.2, 0.26, 0.4, pinkD, 0, 0.34, 0);
    var sash = torus(body, 0.27, 0.055, mat(0xffd964, 0.45, 0.2), 0, 0.18, 0);
    sash.rotation.x = Math.PI/2;
    flower(body, 0, 0.42, 0.24, 0.85, 0xffffff, 0xffd964);
    /* arms */
    [-1,1].forEach(function(s){
      var sh = new THREE.Group();
      sh.position.set(s*0.26, 0.46, 0.02);
      body.add(sh);
      cyl(sh, 0.06, 0.05, 0.38, skin, s*0.1, -0.16, 0).rotation.z = s*0.5;
      ball(sh, 0.075, skin, s*0.2, -0.36, 0.02).castShadow = false;
      var cuff = ball(sh, 0.11, pink, s*0.05, -0.05, 0, 1, 0.8, 1);
      cuff.castShadow = false;
      limb(refs, sh, s, true, { baseZ:s*0.3, ampZ:s*0.3, ampX:0.4,
        phase:s > 0 ? Math.PI : 0 });
    });
    /* wings: two translucent pink pairs */
    [-1,1].forEach(function(s){
      var wp = new THREE.Group();
      wp.position.set(s*0.13, 0.44, -0.2);
      body.add(wp);
      var w = wingMesh(wp, "fairy", 1.0, 0xffc2dd, 0.55, 0xf26fae);
      if(s < 0) w.scale.x = -1;
      wp.rotation.y = s*0.35;
      wing(refs, wp, s, 0.28, 0.52, 9.5);
    });
    /* head: pink hair, flower crown */
    var head3 = new THREE.Group();
    head3.position.set(0, 0.62, 0.02);
    body.add(head3);
    refs.head = head3; refs.headBase = { y:0.62, z:0.02 };
    ball(head3, 0.47, pink, 0, 0.1, -0.12, 1.04, 1.08, 1);
    [-1,1].forEach(function(s){
      var lock = ball(head3, 0.2, pink, s*0.42, -0.22, -0.02, 0.72, 1.7, 0.8);
      swayPart(refs, lock, "z", 0.07, 2.6, s);
      var ear = cone(head3, 0.09, 0.3, skin, s*0.44, 0.14, 0.02);
      ear.rotation.z = s*-1.25;
    });
    ball(head3, 0.4, skin, 0, 0.02, 0.06, 0.96, 1, 0.94);
    [-0.2,0,0.2].forEach(function(fx){
      ball(head3, 0.17, pink, fx, 0.36, 0.3, 1, 0.8, 0.7).castShadow = false;
    });
    var face3 = buildFace(head3, { eyeR:0.1, eyeX:0.17, eyeY:0.04, eyeZ:0.4,
      cheekX:0.29, cheekY:-0.13, cheekZ:0.35, mouthR:0.06, mouthY:-0.14, mouthZ:0.43,
      lashes:true, eyeColor:0x5a2a3a });
    refs.eyes = face3.eyes;
    for(var fi = 0; fi < 6; fi++){
      var fa = -1.1 + fi*0.44;
      flower(head3, Math.sin(fa)*0.4, 0.42 + Math.cos(fa)*0.1, 0.3 - Math.abs(Math.sin(fa))*0.14,
        0.72, fi % 2 ? 0xff8fb8 : 0xffffff, 0xffd964);
    }
    return refs;
  }

  if(stage === 4){
    /* 森林守護者: tall leaf-cloaked guardian with antlers, wooden mask
       and a glowing crystal staff — grounded, imposing */
    refs.mouth = { x:0, y:0.74, z:0.46 };
    refs.bobAmp = 0.025;
    /* long bark legs */
    [-1,1].forEach(function(s){
      var hip = new THREE.Group();
      hip.position.set(s*0.22, -0.34, 0);
      body.add(hip);
      cyl(hip, 0.13, 0.1, 0.62, bark, 0, -0.3, 0);
      var boot = ball(hip, 0.15, barkD, 0, -0.66, 0.08, 0.9, 0.55, 1.45);
      boot.castShadow = false;
      var kneeLeaf = leafMesh(hip, 0.3, 0.13, 0x2e7d46, 0, -0.28, 0.13);
      kneeLeaf.rotation.x = 0.5;
      limb(refs, hip, s, false, { baseZ:s*0.05, ampZ:s*0.04, ampX:0.5,
        phase:s > 0 ? 0 : Math.PI });
    });
    /* leaf cloak behind */
    var cloak = cone(body, 0.68, 1.65, mat(0x1e5c33, 0.7, 0), 0, -0.12, -0.36);
    cloak.rotation.x = Math.PI - 0.14;
    cloak.scale.z = 0.42;
    swayPart(refs, cloak, "x", 0.035, 1.6, 0);
    /* torso: bark + leaf-scale armour */
    cyl(body, 0.32, 0.44, 0.85, bark, 0, 0.12, 0);
    for(var row = 0; row < 3; row++){
      for(var ci = -2; ci <= 2; ci++){
        var scaleLeaf = ball(body, 0.15, (row + ci) % 2 ? leafD : leafM,
          ci*0.17, 0.42 - row*0.24, 0.34 - Math.abs(ci)*0.045, 1.05, 1.25, 0.42);
        scaleLeaf.rotation.x = 0.35;
        scaleLeaf.castShadow = false;
      }
    }
    var belt = torus(body, 0.42, 0.06, mat(0xb9822a, 0.4, 0.4), 0, -0.3, 0);
    belt.rotation.x = Math.PI/2;
    ball(body, 0.11, mat(0x35e08a, 0.25, 0.2, { emissive:0x12a85c, emissiveIntensity:1.1 }),
      0, -0.3, 0.42).castShadow = false;
    /* leaf skirt */
    for(var si = 0; si < 8; si++){
      var sa = si/8 * Math.PI*2;
      var skirt = leafMesh(body, 0.44, 0.15, si % 2 ? 0x2e7d46 : 0x43b45f,
        Math.cos(sa)*0.4, -0.34, Math.sin(sa)*0.36);
      skirt.rotation.set(Math.sin(sa)*0.5 + 2.75, 0, -Math.cos(sa)*0.5);
    }
    /* arms: left free, right holds the staff */
    [-1,1].forEach(function(s){
      var sh = new THREE.Group();
      sh.position.set(s*0.42, 0.44, 0.02);
      body.add(sh);
      var pauldron = ball(sh, 0.24, leafD, s*0.05, 0.06, 0, 1.1, 0.85, 1.1);
      pauldron.castShadow = false;
      leafMesh(sh, 0.36, 0.15, 0x43b45f, s*0.16, 0.12, -0.05).rotation.z = s*-2.4;
      cyl(sh, 0.1, 0.085, 0.55, bark, s*0.09, -0.3, 0.02).rotation.z = s*0.32;
      ball(sh, 0.11, barkD, s*0.18, -0.6, 0.04).castShadow = false;
      if(s > 0){
        /* glowing crystal staff */
        var staff = new THREE.Group();
        staff.position.set(s*0.18, -0.6, 0.1);
        staff.rotation.z = -0.1;
        sh.add(staff);
        cyl(staff, 0.04, 0.05, 1.85, barkD, 0, 0.28, 0);
        var vine = torus(staff, 0.07, 0.02, leafM, 0, 0.75, 0);
        vine.rotation.x = Math.PI/2 - 0.4;
        var crystal = add(staff, new THREE.OctahedronGeometry(0.21),
          mat(0x35e08a, 0.15, 0.1, { emissive:0x12c86c, emissiveIntensity:1.6 }), 0, 1.42, 0);
        crystal.scale.y = 1.5;
        crystal.castShadow = false;
        swayPart(refs, crystal, "y", 0.6, 1.8, 0);
        [-1,1].forEach(function(sd){
          var prong = cone(staff, 0.045, 0.42, bark, sd*0.13, 1.28, 0);
          prong.rotation.z = sd*-0.45;
        });
        var glow = new THREE.PointLight(0x4fe89a, 3.2, 4.2, 2);
        glow.position.set(0, 1.42, 0.25);
        staff.add(glow);
        refs.flames.push({ g:crystal, light:glow, crystal:true });
      }
      limb(refs, sh, s, true, { baseZ:s*0.22, ampZ:s*(s > 0 ? 0.08 : 0.2),
        ampX:s > 0 ? 0.14 : 0.42, phase:s > 0 ? Math.PI : 0 });
    });
    /* head: wooden mask, antlers, leaf mane */
    var head4 = new THREE.Group();
    head4.position.set(0, 0.78, 0.02);
    body.add(head4);
    refs.head = head4; refs.headBase = { y:0.78, z:0.02 };
    ball(head4, 0.4, bark, 0, 0.04, -0.04, 0.95, 1.05, 0.95);
    for(var mi = 0; mi < 9; mi++){
      var ma = -2.2 + mi*0.55;
      var mane = leafMesh(head4, 0.52, 0.19, mi % 2 ? 0x2e7d46 : 0x43b45f,
        Math.sin(ma)*0.4, 0.3 - Math.abs(Math.sin(ma))*0.12, -Math.cos(ma)*0.3 - 0.08);
      mane.rotation.set(2.6, ma*0.6, Math.sin(ma)*0.7);
    }
    var mask = ball(head4, 0.37, mat(0xc9a86a, 0.6, 0), 0, 0.02, 0.16, 0.84, 1.08, 0.62);
    mask.castShadow = false;
    var brow = add(head4, new THREE.BoxGeometry(0.5, 0.09, 0.1), barkD, 0, 0.24, 0.36);
    brow.rotation.x = -0.3;
    brow.castShadow = false;
    [-1,1].forEach(function(s){
      var eye = ball(head4, 0.062, mat(0x7dffb0, 0.2, 0, { emissive:0x2ee87a, emissiveIntensity:2 }),
        s*0.15, 0.1, 0.4, 1.35, 0.62, 0.5);
      eye.castShadow = false;
      eye.userData.baseY = 0.62;
      refs.eyes.push(eye);
      /* antlers */
      var ant = new THREE.Group();
      ant.position.set(s*0.26, 0.38, -0.05);
      ant.rotation.z = s*-0.55;
      head4.add(ant);
      cyl(ant, 0.035, 0.06, 0.62, mat(0xe8cf9f, 0.55, 0), 0, 0.3, 0);
      [[0.34,0.34],[0.52,0.26]].forEach(function(tn, ti){
        var tine = cone(ant, 0.032, tn[1], mat(0xe8cf9f, 0.55, 0), s*(0.1 + ti*0.03), tn[0], 0);
        tine.rotation.z = s*-0.8;
      });
    });
    var nose = cone(head4, 0.07, 0.3, mat(0xa9854f, 0.6, 0), 0, -0.1, 0.42);
    nose.rotation.x = Math.PI/2 + 0.35;
    var mouth4 = torus(head4, 0.09, 0.02, barkD, 0, -0.3, 0.36, Math.PI);
    mouth4.rotation.z = Math.PI;
    mouth4.castShadow = false;
    return refs;
  }

  /* 精靈女王: huge butterfly wings, long gown, flower crown, lotus
     staff — she floats */
  refs.mouth = { x:0, y:0.76, z:0.42 };
  refs.bobAmp = 0.1; refs.hoverY = 0.2;
  var gown = mat(0xfdf6e8, 0.5, 0), gold = mat(0xf5b921, 0.3, 0.45);
  /* long gown with gold trim + petal overskirt */
  var skirt5 = cone(body, 0.72, 1.7, gown, 0, -0.24, 0);
  skirt5.rotation.x = Math.PI;
  skirt5.scale.z = 0.86;
  var hem = torus(body, 0.7, 0.045, gold, 0, -1.06, 0);
  hem.rotation.x = Math.PI/2;
  hem.scale.set(1, 0.86, 1);
  [-1,1].forEach(function(s){
    var over = petalMesh(body, 1.05, 0.34, 0xf7e3b8, s*0.34, 0.28, 0.3, 0.92);
    over.rotation.set(2.95, s*0.35, s*0.22);
    var train = petalMesh(body, 1.2, 0.4, 0xfdf0d8, s*0.2, 0.1, -0.42, 0.9);
    train.rotation.set(2.7, s*-0.3, s*-0.15);
  });
  cyl(body, 0.24, 0.34, 0.55, gown, 0, 0.42, 0);
  var waist = torus(body, 0.33, 0.05, gold, 0, 0.2, 0);
  waist.rotation.x = Math.PI/2;
  flower(body, 0, 0.2, 0.34, 0.9, 0xff8fb8, 0xffd964);
  flower(body, 0, 0.58, 0.26, 0.75, 0xffffff, 0xffd964);
  /* arms: right holds the lotus staff */
  [-1,1].forEach(function(s){
    var sh = new THREE.Group();
    sh.position.set(s*0.3, 0.6, 0.02);
    body.add(sh);
    var sleeve = cone(sh, 0.17, 0.55, mat(0xfdf0d8, 0.55, 0), s*0.1, -0.2, 0);
    sleeve.rotation.x = Math.PI;
    sleeve.rotation.z = s*0.35;
    cyl(sh, 0.055, 0.045, 0.42, skin, s*0.14, -0.34, 0.02).rotation.z = s*0.55;
    ball(sh, 0.07, skin, s*0.26, -0.54, 0.04).castShadow = false;
    if(s > 0){
      var staff5 = new THREE.Group();
      staff5.position.set(s*0.26, -0.54, 0.12);
      staff5.rotation.z = -0.08;
      sh.add(staff5);
      cyl(staff5, 0.032, 0.04, 2.05, gold, 0, 0.34, 0);
      /* lotus bloom on top */
      var lotus = new THREE.Group();
      lotus.position.set(0, 1.48, 0);
      staff5.add(lotus);
      for(var li = 0; li < 7; li++){
        var la = li/7 * Math.PI*2;
        var lp = petalMesh(lotus, 0.42, 0.15, li % 2 ? 0xffe9c9 : 0xfff6e0,
          Math.cos(la)*0.1, 0, Math.sin(la)*0.1);
        lp.rotation.set(Math.sin(la)*0.75, -la + Math.PI/2, -Math.cos(la)*0.75);
      }
      var heart = ball(lotus, 0.13, mat(0xaef29a, 0.25, 0, { emissive:0x5ec84a, emissiveIntensity:1.5 }),
        0, 0.1, 0);
      heart.castShadow = false;
      var glow5 = new THREE.PointLight(0xb8f79a, 3, 4.2, 2);
      glow5.position.set(0, 0.2, 0.25);
      lotus.add(glow5);
      refs.flames.push({ g:heart, light:glow5, crystal:true });
      swayPart(refs, lotus, "z", 0.06, 1.7, 0);
    }
    limb(refs, sh, s, true, { baseZ:s*0.34, ampZ:s*(s > 0 ? 0.07 : 0.24),
      ampX:s > 0 ? 0.12 : 0.36, phase:s > 0 ? Math.PI : 0 });
  });
  /* huge butterfly wings, two pairs */
  [-1,1].forEach(function(s){
    var wp = new THREE.Group();
    wp.position.set(s*0.14, 0.58, -0.24);
    body.add(wp);
    var w = wingMesh(wp, "fairy", 1.42, 0xd8f2b8, 0.5, 0xb9822a);
    if(s < 0) w.scale.x = -1;
    [[0.85,0.62,0.11],[1.15,0.34,0.085],[0.62,0.2,0.07],[0.95,-0.28,0.09]].forEach(function(sp){
      var dot = ball(wp, sp[2], mat(0xf5b921, 0.35, 0.4), s*sp[0], sp[1], 0.015, 1, 1, 0.25);
      dot.castShadow = false;
    });
    wp.rotation.y = s*0.3;
    wing(refs, wp, s, 0.2, 0.36, 5.2);
    var wp2 = new THREE.Group();
    wp2.position.set(s*0.12, 0.34, -0.26);
    body.add(wp2);
    var w2 = wingMesh(wp2, "fairy", 0.92, 0xffe9b8, 0.45, 0xb9822a);
    if(s < 0) w2.scale.x = -1;
    wp2.rotation.y = s*0.38;
    wing(refs, wp2, s, -0.42, 0.3, 5.2);
  });
  /* head: silver hair, flower crown, small gold antlers */
  var head5 = new THREE.Group();
  head5.position.set(0, 0.88, 0.02);
  body.add(head5);
  refs.head = head5; refs.headBase = { y:0.88, z:0.02 };
  var hair = mat(0xe8e4da, 0.6, 0);
  ball(head5, 0.46, hair, 0, 0.08, -0.14, 1.02, 1.1, 1);
  var backHair = cone(head5, 0.42, 1.5, hair, 0, -0.75, -0.3);
  backHair.rotation.x = Math.PI - 0.12;
  backHair.scale.z = 0.5;
  swayPart(refs, backHair, "z", 0.04, 1.8, 0);
  [-1,1].forEach(function(s){
    var lock5 = ball(head5, 0.16, hair, s*0.4, -0.42, 0.08, 0.7, 2.6, 0.75);
    swayPart(refs, lock5, "z", 0.05, 2.2, s*1.4);
    var ear5 = cone(head5, 0.08, 0.34, skin, s*0.43, 0.16, 0.02);
    ear5.rotation.z = s*-1.3;
    var ant5 = cone(head5, 0.045, 0.42, gold, s*0.24, 0.52, -0.04);
    ant5.rotation.z = s*-0.5;
    var tine5 = cone(head5, 0.032, 0.24, gold, s*0.36, 0.6, -0.04);
    tine5.rotation.z = s*-1.05;
  });
  ball(head5, 0.39, skin, 0, 0, 0.06, 0.95, 1.02, 0.94);
  var face5 = buildFace(head5, { eyeR:0.095, eyeX:0.165, eyeY:0.03, eyeZ:0.39,
    cheekX:0.28, cheekY:-0.13, cheekZ:0.34, mouthR:0.055, mouthY:-0.15, mouthZ:0.42,
    lashes:true, eyeColor:0x3a5a2a });
  refs.eyes = face5.eyes;
  for(var fi5 = 0; fi5 < 7; fi5++){
    var fa5 = -1.25 + fi5*0.42;
    flower(head5, Math.sin(fa5)*0.41, 0.44 + Math.cos(fa5)*0.09, 0.28 - Math.abs(Math.sin(fa5))*0.16,
      0.8, [0xffffff,0xff8fb8,0xffd964][fi5 % 3], 0xffb35c);
  }
  return refs;
}

/* ---------- 🔥 小龍 (fire, v4.6.1 redesign) ----------
   Chibi toy dragon: oversized round head, pear-shaped body, huge
   glossy eyes, pink blush, cream belly, smooth vinyl finish and
   layered scalloped wings. Every stage is a different silhouette:
   a baby peeking out of its cracked spotted egg, a chubby sitting
   coral baby with nub wings, a slim upright flyer with a flame
   crest, a bulky grounded giant with big curved gold horns, and a
   crimson legendary dragon — deep red body, gold horns and
   whiskers, gold-red flame mane and wings, floating red crystals
   and warm clouds (red, never blue). */
function dragonEggTexture(){
  if(texCache.dragonEgg) return texCache.dragonEgg;
  var c = makeCanvas(512,512), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,512);
  grad.addColorStop(0,"#fff6e2"); grad.addColorStop(1,"#f6dcae");
  g.fillStyle = grad; g.fillRect(0,0,512,512);
  [[90,110,46],[300,80,36],[450,180,50],[160,280,56],[390,360,44],[80,430,40],
   [270,470,32],[470,450,28],[210,170,28],[350,240,24],[120,360,26],[430,300,30]]
  .forEach(function(s,i){
    var rg = g.createRadialGradient(s[0], s[1], 2, s[0], s[1], s[2]);
    rg.addColorStop(0, i % 2 ? "rgba(255,150,60,.95)" : "rgba(244,84,58,.92)");
    rg.addColorStop(0.75, i % 2 ? "rgba(255,120,50,.75)" : "rgba(230,70,45,.7)");
    rg.addColorStop(1, "rgba(255,150,60,0)");
    g.beginPath(); g.ellipse(s[0], s[1], s[2], s[2]*0.85, 0.3, 0, Math.PI*2);
    g.fillStyle = rg; g.fill();
  });
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.dragonEgg = tex;
  return tex;
}
function buildDragon(stage){
  var refs = newRefs("dragon", stage);
  var body = refs.body;
  refs.retractScale = 0.5;
  var goldM = toy(0xf5b921, 0.26, 0.5);
  var creamM = toy(0xfff0d2, 0.44, 0);

  /* per-stage palette: peach baby -> coral flyer -> rich red giant
     -> crimson-and-gold legend */
  var LOOK = [null,
    { skin:0xffa06e, skinD:0xf07a4a, belly:0xffeec9, snout:0xffe0b8, horn:0xfff3dd,
      crest:0xffa53c, crestIn:0xffe08a, wing:0xffb37a, wingD:0xf07a4a, iris:0x9a4410 },
    { skin:0xff9a68, skinD:0xe86a42, belly:0xffeec9, snout:0xffdfb4, horn:0xfff3dd,
      crest:0xff9a3c, crestIn:0xffe08a, wing:0xffab6e, wingD:0xe86a42, iris:0x9a4410 },
    { skin:0xf96a48, skinD:0xd64a2e, belly:0xffe7ba, snout:0xffd3a0, horn:0xf6e3c2,
      crest:0xff7a2a, crestIn:0xffc94d, wing:0xff8f57, wingD:0xd64a2e, iris:0x8a3410 },
    { skin:0xe0442e, skinD:0xb52e1e, belly:0xf8e2b2, snout:0xf4c892, horn:0xf5b921,
      crest:0xff6a2a, crestIn:0xffb35c, wing:0xf0703c, wingD:0xa82a1e, iris:0x7a2a0e },
    { skin:0xc81e2e, skinD:0x96121f, belly:0xf6dfae, snout:0xf2c48d, horn:0xf5c94b,
      crest:0xff5a2a, crestIn:0xffd964, wing:0xe83a30, wingD:0x8a1220, iris:0x8a1a10 }
  ][stage];
  var skin = toy(LOOK.skin, 0.34), skinD = toy(LOOK.skinD, 0.38);
  var bellyM = toy(LOOK.belly, 0.44), snoutM = toy(LOOK.snout, 0.42);
  var hornM = toy(LOOK.horn, stage >= 4 ? 0.26 : 0.42, stage >= 4 ? 0.5 : 0.05);
  var crestM = toy(LOOK.crest, 0.38, 0.05,
    stage === 5 ? { emissive:0xd83a12, emissiveIntensity:0.75 } : null);
  var crestInM = toy(LOOK.crestIn, 0.38, 0.05,
    stage === 5 ? { emissive:0xe89a1e, emissiveIntensity:0.8 } : null);

  /* smooth curved horn: three tapering segments along an arc */
  function curvedHorn(parent, side, x, y, z, len, r){
    var g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    [[0,0,0,1,-0.35],[0.32,0.42,-0.3,0.72,-0.75],[0.55,0.78,-0.62,0.45,-1.15]]
    .forEach(function(seg){
      var c = cone(g, r*seg[3], len*0.62*seg[3] + len*0.18, hornM,
        side*seg[0]*len*0.55, seg[1]*len*0.55, seg[2]*len*0.55);
      c.rotation.set(seg[4], 0, side*-0.5);
      c.castShadow = false;
    });
    return g;
  }
  function makeHead(x, y, z, r, opt){
    opt = opt || {};
    var head = new THREE.Group();
    head.position.set(x, y, z);
    body.add(head);
    refs.head = head;
    refs.headBase = { y:y, z:z };
    ball(head, r, skin, 0, 0, 0, 1.04, 0.98, 0.98);
    /* chubby cheeks + wide rounded cream muzzle */
    [-1,1].forEach(function(s){
      ball(head, r*0.42, skin, s*r*0.66, -r*0.34, r*0.42, 0.9, 0.85, 0.85).castShadow = false;
    });
    ball(head, r*0.6, snoutM, 0, -r*0.44, r*0.6, 1.14, 0.74, 0.9).castShadow = false;
    ball(head, r*0.34, snoutM, 0, -r*0.74, r*0.52, 1, 0.58, 0.85).castShadow = false;
    [-1,1].forEach(function(s){
      ball(head, r*0.045, toy(0x7a3a28, 0.6, 0), s*r*0.2, -r*0.28, r*1.12).castShadow = false;
      curvedHorn(head, s, s*r*0.52, r*0.74, -r*0.24, opt.hornLen, r*0.2);
      if(opt.horn2) curvedHorn(head, s, s*r*0.86, r*0.4, -r*0.34, opt.hornLen*0.55, r*0.14);
      /* rounded ear fins, two soft lobes */
      var fin = ball(head, r*0.4, toy(LOOK.wing, 0.42, 0.03),
        s*r*1.0, r*0.06, -r*0.18, 0.55, 1.05, 0.22);
      fin.rotation.z = s*-0.5;
      fin.castShadow = false;
      var finIn = ball(head, r*0.26, crestInM, s*r*1.0, r*0.04, -r*0.1, 0.5, 1, 0.2);
      finIn.rotation.z = s*-0.5;
      finIn.castShadow = false;
      if(opt.brow){
        var brow = ball(head, r*0.24, skinD, s*r*0.46, r*0.56, r*0.78, 1.3, 0.32, 0.5);
        brow.rotation.z = s*-0.1;
        brow.castShadow = false;
      }
    });
    /* layered flame crest down the centre of the head */
    (opt.crest || []).forEach(function(cp){
      var spike = cone(head, r*0.22, cp[2], crestM, 0, cp[0], cp[1]);
      spike.rotation.x = -0.4;
      spike.scale.z = 0.42;
      spike.castShadow = false;
      var inner = cone(head, r*0.12, cp[2]*0.62, crestInM, 0, cp[0] - cp[2]*0.1, cp[1] + r*0.1);
      inner.rotation.x = -0.4;
      inner.scale.z = 0.42;
      inner.castShadow = false;
    });
    var face = buildFace(head, { toy:true, eyeR:r*0.3, eyeX:r*0.48, eyeY:r*0.16,
      eyeZ:r*0.82, cheekX:r*0.72, cheekY:-r*0.4, cheekZ:r*0.62,
      mouthR:r*0.21, mouthY:-r*0.62, mouthZ:r*1.04,
      lashes:!!opt.lashes, open:!!opt.open, iris:LOOK.iris, eyeColor:0x2c1408 });
    refs.eyes = face.eyes;
    if(opt.fang){
      var fang = cone(head, r*0.07, r*0.26, creamM, r*0.26, -r*0.74, r*1.02);
      fang.rotation.x = Math.PI;
      fang.castShadow = false;
    }
    if(opt.whiskers){
      [-1,1].forEach(function(s){
        var curve = new THREE.CubicBezierCurve3(
          new THREE.Vector3(s*r*0.42, -r*0.44, r*1.06),
          new THREE.Vector3(s*r*1.4, -r*0.7, r*1.1),
          new THREE.Vector3(s*r*1.72, r*0.02, r*0.42),
          new THREE.Vector3(s*r*1.5, r*0.66, r*0.05));
        var whisker = add(head, new THREE.TubeGeometry(curve, 24, r*0.042, 8),
          toy(0xf5c94b, 0.28, 0.45, { emissive:0x9a6a10, emissiveIntensity:0.5 }), 0, 0, 0);
        whisker.castShadow = false;
        swayPart(refs, whisker, "z", 0.05, 2.1, s);
        ball(head, r*0.07, goldM, s*r*1.5, r*0.66, r*0.05).castShadow = false;
      });
    }
    return head;
  }
  /* layered scalloped wings: darker back layer + bright front layer,
     finger struts and a little claw at the tip */
  function wings(x, y, z, len, base, amp, speed){
    [-1,1].forEach(function(s){
      var pivot = new THREE.Group();
      pivot.position.set(s*x, y, z);
      pivot.rotation.y = s*0.18;
      body.add(pivot);
      var wg = new THREE.Group();
      wg.scale.x = s;
      pivot.add(wg);
      var back = new THREE.Group();
      back.position.z = -0.045;
      back.rotation.z = 0.22;
      back.scale.setScalar(0.84);
      wg.add(back);
      wingMesh(back, "dragon", len, LOOK.wingD, 0.97, LOOK.wingD);
      wingMesh(wg, "dragon", len, LOOK.wing, 0.97, LOOK.wingD);
      [[0.62,0.42,0.55],[0.48,0.15,0.45],[0.32,-0.08,0.34]].forEach(function(st){
        var strut = cyl(wg, 0.02, 0.028, len*st[2], toy(LOOK.wingD, 0.45, 0.05),
          len*st[0]*0.55, len*st[1]*0.55, 0.015);
        strut.rotation.z = -Math.atan2(st[0], st[1]) + 0.35;
        strut.castShadow = false;
      });
      var claw = cone(wg, 0.045, 0.2, creamM, len*0.98, len*0.62, 0.02);
      claw.rotation.z = -0.7;
      claw.castShadow = false;
      ball(wg, 0.11, skin, 0.02, 0.02, 0.02).castShadow = false;
      wing(refs, pivot, s, base, amp, speed);
    });
  }
  function arm(side, x, y, z, baseZ, thick, band){
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    body.add(pivot);
    ball(pivot, 0.21*thick, skin, side*0.05, -0.08, 0, 1, 1.1, 1).castShadow = false;
    var fore = cyl(pivot, 0.12*thick, 0.1*thick, 0.34, skin, side*0.13, -0.28, 0.03);
    fore.rotation.z = side*0.3;
    ball(pivot, 0.145*thick, skin, side*0.2, -0.46, 0.06, 1, 0.92, 1.05).castShadow = false;
    [-0.075,0,0.075].forEach(function(tx){
      var claw = cone(pivot, 0.032, 0.14, creamM, side*0.2 + tx, -0.58, 0.1);
      claw.rotation.x = Math.PI - 0.25;
      claw.castShadow = false;
    });
    if(band){
      var b = torus(pivot, 0.135*thick, 0.038, goldM, side*0.16, -0.36, 0.04);
      b.rotation.x = Math.PI/2 - 0.3;
      b.castShadow = false;
    }
    limb(refs, pivot, side, true,
      { baseZ:baseZ, ampZ:side*0.24, ampX:0.4, phase:side > 0 ? Math.PI : 0, retract:0.3 });
    return pivot;
  }
  function leg(side, x, y, z, sitting, thick, band){
    var pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    body.add(pivot);
    if(sitting){
      ball(pivot, 0.31*thick, skin, side*0.14, -0.1, 0.14, 0.88, 0.8, 1.12);
      var footS = ball(pivot, 0.26, skin, side*0.27, -0.25, 0.46, 0.98, 0.52, 1.32);
      footS.rotation.y = side*0.4;
      ball(pivot, 0.175, bellyM, side*0.27, -0.16, 0.5, 0.82, 0.34, 1.05).castShadow = false;
      [-0.1,0,0.1].forEach(function(tx){
        ball(pivot, 0.056, creamM, side*0.27 + tx, -0.31, 0.75).castShadow = false;
      });
    } else {
      ball(pivot, 0.29*thick, skin, side*0.05, -0.14, 0, 0.92, 1.18, 0.95);
      cyl(pivot, 0.135*thick, 0.115*thick, 0.32, skin, side*0.05, -0.38, 0.02);
      var foot = ball(pivot, 0.25, skinD, side*0.05, -0.58, 0.17, 1.02, 0.5, 1.42);
      foot.castShadow = false;
      [-0.11,0,0.11].forEach(function(tx){
        var claw = cone(pivot, 0.042, 0.18, creamM, side*0.05 + tx, -0.62, 0.48);
        claw.rotation.x = Math.PI/2 - 0.2;
        claw.castShadow = false;
      });
      if(band){
        var b = torus(pivot, 0.155*thick, 0.04, goldM, side*0.05, -0.47, 0.03);
        b.rotation.x = Math.PI/2 - 0.15;
        b.castShadow = false;
      }
    }
    limb(refs, pivot, side, false,
      { baseZ:side*(sitting ? 0.3 : 0.08), ampZ:side*0.12, ampX:sitting ? 0.08 : 0.42,
        phase:side > 0 ? 0.4 : Math.PI + 0.4, retract:0.3 });
    return pivot;
  }
  function tailCurl(side, x, y, z, s, spikes){
    var tail = new THREE.Group();
    tail.position.set(x, y, z);
    body.add(tail);
    refs.tail = tail;
    var pts = [[0,0,-0.22,0.23],[0.36,-0.15,-0.42,0.19],[0.7,-0.21,-0.36,0.155],
               [0.95,-0.13,0.02,0.12],[1.04,0.05,0.38,0.095]];
    pts.forEach(function(tp,i){
      ball(tail, tp[3]*s, i % 2 ? skinD : skin, side*tp[0]*s, tp[1]*s, tp[2]*s).castShadow = false;
      ball(tail, tp[3]*0.72*s, bellyM, side*tp[0]*s, tp[1]*s - tp[3]*0.45*s,
        tp[2]*s + tp[3]*0.5*s, 0.85, 0.7, 0.8).castShadow = false;
      if(spikes && i < 4){
        var spike = cone(tail, 0.065*s, 0.24*s, crestM,
          side*tp[0]*s, tp[1]*s + tp[3]*s + 0.05, tp[2]*s - 0.04);
        spike.rotation.x = -0.5;
        spike.scale.z = 0.45;
        spike.castShadow = false;
      }
    });
    var flame = flameGroup(tail, side*1.04*s, 0.18*s, 0.44*s, 0.9*s, null, 0xff8a3c);
    refs.flames.push(flame);
    refs.flame = flame.g; refs.flameLight = flame.light;
    return tail;
  }
  function bellyGrooves(cy, cz, r){
    [-0.19,0,0.19].forEach(function(dy){
      var groove = torus(body, r*(1 - Math.abs(dy)*0.65), 0.016, toy(0xe0b878, 0.55, 0),
        0, cy + dy, cz);
      groove.rotation.x = Math.PI/2 - 0.5;
      groove.scale.set(1, 1.25, 1);
      groove.castShadow = false;
    });
  }
  function necklace(gemColor, y, z, r){
    var chain = torus(body, r, 0.034, goldM, 0, y, z);
    chain.rotation.x = 1.18;
    chain.castShadow = false;
    var setting = cone(body, 0.12, 0.22, goldM, 0, y - r*0.78, z + r*0.72);
    setting.rotation.x = Math.PI;
    setting.castShadow = false;
    var gem = add(body, new THREE.OctahedronGeometry(0.15),
      toy(gemColor, 0.16, 0.25, { emissive:gemColor, emissiveIntensity:0.6 }),
      0, y - r*0.94, z + r*0.78);
    gem.scale.y = 1.5;
    gem.castShadow = false;
    refs.flames.push({ g:gem, light:null, crystal:true });
  }

  if(stage === 1){
    /* 龍蛋: baby dragon peeking out of its cracked spotted egg,
       tiny arms gripping the shell rim, flame dancing on its head */
    refs.egg = true;
    refs.mouth = { x:0, y:0.28, z:0.62 };
    refs.bobAmp = 0.03;
    var pts = [];
    [[0.01,-0.98],[0.55,-0.92],[0.84,-0.62],[0.94,-0.18],[0.9,0.14],[0.78,0.3]]
      .forEach(function(p){ pts.push(new THREE.Vector2(p[0], p[1])); });
    var egg = add(body, new THREE.LatheGeometry(pts, 44),
      new THREE.MeshStandardMaterial({ map:dragonEggTexture(), roughness:0.34, metalness:0.03 }),
      0, -0.04, 0, 0.96, 0.96, 0.96);
    refs.eggMesh = egg;
    /* jagged shell rim */
    for(var ri = 0; ri < 11; ri++){
      var ra = ri/11 * Math.PI*2;
      var shard = cone(body, 0.13, 0.24 + (ri % 3)*0.09, creamM,
        Math.sin(ra)*0.74, 0.3, Math.cos(ra)*0.74);
      shard.rotation.set(Math.cos(ra)*0.35, 0, -Math.sin(ra)*0.35);
      shard.scale.z = 0.55;
      shard.castShadow = false;
    }
    /* fallen shell cap beside the egg */
    var cap = ball(body, 0.34, creamM, 0.92, -0.86, 0.42, 1, 0.55, 1);
    cap.rotation.z = 0.5;
    ball(body, 0.13, toy(0xf4543a, 0.45, 0), 0.86, -0.72, 0.62, 1, 0.5, 1).castShadow = false;
    /* the baby: big head, tiny horns, arms on the rim */
    var head1 = makeHead(0, 0.56, 0.12, 0.5, { hornLen:0.24, lashes:true, open:true,
      crest:[[0.42,-0.12,0.3],[0.36,-0.34,0.22]] });
    [-1,1].forEach(function(s){
      var a = ball(body, 0.13, skin, s*0.52, 0.22, 0.5, 0.85, 1.15, 0.9);
      a.rotation.z = s*0.5;
      a.castShadow = false;
      [-0.06,0.02,0.1].forEach(function(tx){
        ball(body, 0.04, creamM, s*0.58 + tx, 0.1, 0.62).castShadow = false;
      });
    });
    var flame1 = flameGroup(head1, 0, 0.52, -0.05, 0.85, null, 0xff8a3c);
    refs.flames.push(flame1);
    refs.flame = flame1.g; refs.flameLight = flame1.light;
    [[-0.88,-0.9,0.4,0.3],[0.9,-0.92,0.28,0.25],[-0.56,-0.96,0.72,0.2],
     [0.58,-0.95,0.68,0.21],[-0.98,-0.93,-0.2,0.24],[0.98,-0.93,-0.25,0.22]]
    .forEach(function(r){
      var rock = add(body, new THREE.DodecahedronGeometry(r[3], 0), toy(0x4a3a36, 0.85, 0),
        r[0], r[1], r[2]);
      rock.scale.y = 0.62;
      rock.rotation.set(r[0]*2, r[2]*3, 0);
    });
    [[-0.42,-1.0,0.9],[0.4,-1.0,0.9],[0.02,-1.01,0.97]].forEach(function(p){
      var ember = ball(body, 0.07, toy(0xff7a2a, 0.4, 0,
        { emissive:0xff5a12, emissiveIntensity:1.9 }), p[0], p[1], p[2], 1, 0.55, 1);
      ember.castShadow = false;
    });
    return refs;
  }
  if(stage === 2){
    /* 幼龍: chubby sitting peach baby, nub wings, tail curled round */
    refs.mouth = { x:0, y:0.1, z:0.8 };
    refs.bobAmp = 0.03;
    ball(body, 0.6, skin, 0, -0.42, -0.1, 1.02, 0.96, 0.96);
    ball(body, 0.47, bellyM, 0, -0.48, 0.24, 0.88, 1.05, 0.75).castShadow = false;
    bellyGrooves(-0.46, 0.28, 0.39);
    spotsOn(body, [[-0.44,-0.06,0.32,0.085],[0.46,-0.14,0.28,0.075],[-0.52,-0.42,0.2,0.065]],
      LOOK.skinD, 0.45);
    wings(0.42, 0.08, -0.42, 0.66, 0.6, 0.45, 8.5);
    arm(-1, -0.52, -0.22, 0.2, -0.55, 1, false);
    arm(1, 0.52, -0.22, 0.2, 0.55, 1, false);
    leg(-1, -0.36, -0.68, 0.14, true, 1.05, false);
    leg(1, 0.36, -0.68, 0.14, true, 1.05, false);
    tailCurl(1, 0.26, -0.64, -0.44, 0.95, false);
    makeHead(0, 0.44, 0.16, 0.57, { hornLen:0.32, lashes:true, open:true, fang:true,
      crest:[[0.52,-0.14,0.36],[0.46,-0.38,0.27]] });
    return refs;
  }
  if(stage === 3){
    /* 飛龍: slim upright flyer, big layered wings, flame crest and
       glowing chest emblem, legs dangling */
    refs.mouth = { x:0, y:0.44, z:0.82 };
    refs.bobAmp = 0.09; refs.hoverY = 0.14;
    ball(body, 0.53, skin, 0, -0.24, -0.06, 0.94, 1.2, 0.92);
    ball(body, 0.43, bellyM, 0, -0.3, 0.24, 0.84, 1.16, 0.72).castShadow = false;
    bellyGrooves(-0.36, 0.28, 0.36);
    var emblem = cone(body, 0.14, 0.36, crestM, 0, 0.06, 0.52);
    emblem.scale.z = 0.35;
    emblem.castShadow = false;
    var emblemIn = cone(body, 0.075, 0.23, crestInM, 0, 0.02, 0.56);
    emblemIn.scale.z = 0.35;
    emblemIn.castShadow = false;
    cyl(body, 0.21, 0.29, 0.42, skin, 0, 0.34, 0.06);
    /* flame collar */
    for(var ci = 0; ci < 7; ci++){
      var ca = -1.1 + ci*0.37;
      var collar = cone(body, 0.09, 0.3, ci % 2 ? crestInM : crestM,
        Math.sin(ca)*0.34, 0.32 - Math.abs(Math.sin(ca))*0.05, Math.cos(ca)*0.3 - 0.04);
      collar.rotation.set(0.5, 0, -Math.sin(ca)*0.7);
      collar.scale.z = 0.5;
      collar.castShadow = false;
    }
    wings(0.38, 0.2, -0.36, 1.34, 0.1, 0.52, 6.4);
    arm(-1, -0.5, 0.0, 0.14, -0.9, 0.95, false);
    arm(1, 0.5, 0.0, 0.14, 0.9, 0.95, false);
    leg(-1, -0.3, -0.64, 0.06, false, 0.95, false);
    leg(1, 0.3, -0.64, 0.06, false, 0.95, false);
    tailCurl(1, 0.2, -0.7, -0.42, 1.05, true);
    makeHead(0, 0.7, 0.18, 0.53, { hornLen:0.48, horn2:true, open:true, fang:true,
      crest:[[0.5,-0.12,0.46],[0.44,-0.36,0.38],[0.35,-0.56,0.29]] });
    return refs;
  }
  if(stage === 4){
    /* 巨龍: bulky grounded giant, huge raised wings, big curved gold
       horns, ruby necklace and gold bands */
    refs.mouth = { x:0, y:0.54, z:0.88 };
    refs.bobAmp = 0.025;
    ball(body, 0.68, skin, 0, -0.08, -0.08, 1.04, 1.16, 0.98);
    ball(body, 0.55, bellyM, 0, -0.16, 0.32, 0.88, 1.14, 0.74).castShadow = false;
    bellyGrooves(-0.22, 0.36, 0.45);
    spotsOn(body, [[-0.56,0.34,0.32,0.095],[0.58,0.26,0.28,0.085]], LOOK.crest, 0.45);
    cyl(body, 0.28, 0.38, 0.46, skin, 0, 0.52, 0.08);
    necklace(0xe83a4d, 0.44, 0.32, 0.41);
    wings(0.48, 0.36, -0.42, 1.46, 0.24, 0.34, 4.8);
    arm(-1, -0.64, 0.22, 0.12, -0.45, 1.35, true);
    arm(1, 0.64, 0.22, 0.12, 0.45, 1.35, true);
    leg(-1, -0.4, -0.52, 0.06, false, 1.3, true);
    leg(1, 0.4, -0.52, 0.06, false, 1.3, true);
    tailCurl(1, 0.28, -0.58, -0.52, 1.2, true);
    makeHead(0, 0.86, 0.2, 0.55, { hornLen:0.72, horn2:true, brow:true, fang:true,
      crest:[[0.52,-0.14,0.54],[0.46,-0.4,0.44],[0.37,-0.62,0.33]] });
    return refs;
  }
  /* 傳說神龍: crimson legend — deep red body, gold curved horns and
     whiskers, gold-red flame mane and layered wings, floating red
     crystals and flame orbs, warm clouds at its feet */
  refs.mouth = { x:0, y:0.48, z:0.84 };
  refs.bobAmp = 0.1; refs.hoverY = 0.18;
  ball(body, 0.56, skin, 0, -0.2, -0.06, 0.96, 1.2, 0.92);
  ball(body, 0.46, bellyM, 0, -0.26, 0.26, 0.85, 1.16, 0.72).castShadow = false;
  bellyGrooves(-0.32, 0.3, 0.39);
  [[-0.37,0.16,0.37],[0.39,-0.04,0.35],[-0.41,-0.36,0.29]].forEach(function(p){
    ball(body, 0.055, toy(0xffd964, 0.25, 0.3,
      { emissive:0xe89a1e, emissiveIntensity:1.6 }), p[0], p[1], p[2]).castShadow = false;
  });
  cyl(body, 0.22, 0.3, 0.42, skin, 0, 0.38, 0.06);
  necklace(0xff2a3a, 0.36, 0.32, 0.39);
  wings(0.42, 0.26, -0.36, 1.46, 0.26, 0.42, 5.2);
  arm(-1, -0.54, 0.06, 0.14, -0.62, 1.1, true);
  arm(1, 0.54, 0.06, 0.14, 0.62, 1.1, true);
  leg(-1, -0.32, -0.6, 0.06, false, 1.1, true);
  leg(1, 0.32, -0.6, 0.06, false, 1.1, true);
  tailCurl(1, 0.22, -0.66, -0.44, 1.1, true);
  var head5 = makeHead(0, 0.74, 0.18, 0.54, { hornLen:0.66, horn2:true, lashes:true,
    whiskers:true, open:true,
    crest:[[0.52,-0.12,0.58],[0.46,-0.38,0.48],[0.37,-0.6,0.37]] });
  /* flame mane fanning behind the head, gold over crimson */
  [-1,1].forEach(function(s){
    [0.34,0.06,-0.22].forEach(function(my,i){
      var mane = cone(head5, 0.12, 0.58 - i*0.08, i % 2 ? crestInM : crestM,
        s*(0.44 + i*0.06), my, -0.38);
      mane.rotation.set(-0.55, 0, s*-0.85);
      mane.scale.z = 0.42;
      mane.castShadow = false;
      var maneIn = cone(head5, 0.065, 0.38 - i*0.05, crestInM,
        s*(0.44 + i*0.06), my - 0.04, -0.3);
      maneIn.rotation.set(-0.55, 0, s*-0.85);
      maneIn.scale.z = 0.42;
      maneIn.castShadow = false;
    });
  });
  /* floating red crystals + flame orbs */
  [[-1.08,0.58,0.15,0.17],[1.1,0.32,0.05,0.14],[-0.95,-0.22,0.3,0.12],[0.98,0.88,-0.1,0.11]]
  .forEach(function(cp){
    var crystal = add(body, new THREE.OctahedronGeometry(cp[3]),
      toy(0xe83a4d, 0.18, 0.2, { emissive:0xb8122a, emissiveIntensity:1.15 }),
      cp[0], cp[1], cp[2]);
    crystal.scale.y = 1.6;
    crystal.castShadow = false;
    refs.flames.push({ g:crystal, light:null, crystal:true });
    swayPart(refs, crystal, "y", 0.5, 1.3, cp[0]*3);
  });
  [[-1.0,0.05,0.35],[1.02,0.62,0.3]].forEach(function(op,i){
    var orb = flameGroup(body, op[0], op[1], op[2], 0.55, null, null);
    refs.flames.push(orb);
    swayPart(refs, orb.g, "z", 0.12, 1.8, i*2.2);
  });
  /* warm clouds drifting at the base */
  [[-0.7,-1.02,0.28,0.33],[0.02,-1.1,0.42,0.39],[0.76,-1.0,0.3,0.3],
   [-0.34,-0.94,-0.32,0.27],[0.52,-1.06,-0.28,0.25]].forEach(function(cl,i){
    var cloud = new THREE.Group();
    cloud.position.set(cl[0], cl[1], cl[2]);
    body.add(cloud);
    var cm = toy(0xfff1dc, 0.8, 0);
    ball(cloud, cl[3], cm, 0, 0, 0, 1.35, 0.55, 1).castShadow = false;
    ball(cloud, cl[3]*0.7, cm, cl[3]*0.75, cl[3]*0.22, 0.05, 1.2, 0.6, 1).castShadow = false;
    ball(cloud, cl[3]*0.6, cm, -cl[3]*0.8, cl[3]*0.15, -0.03, 1.2, 0.55, 1).castShadow = false;
    swayPart(refs, cloud, "z", 0.03, 1.4, i*1.7);
  });
  return refs;
}
function buildPet(pet, stage){
  if(pet === "fairy") return buildFairy(stage);
  if(pet === "dragon") return buildDragon(stage);
  return buildTurtle(stage);
}

/* ---------- wearable accessories (shop / achievements) ---------- */
/* Accessory anchors per pet + stage so the same shop items sit
   sensibly on a seed, a queen, a dragon egg and a giant dragon.
   head = [bowY, glassesY, glassesZ, crownY, capY] in head space
   (stage 1 uses body space); body = [scarfY, scarfZ, scarfR,
   capeY, capeZ, medalY, medalZ]; s = overall scale. */
var ACC_ANCHORS = {
  turtle: [
    { head:[0.95,0.58,0.62,1.04,0.98], body:[-0.05,0.1,0.62,0.12,-0.7,0.0,0.35], s:0.95 },
    { head:[0.52,0.08,0.52,0.6,0.54], body:[0.02,0.3,0.42,0.06,-0.62,-0.02,0.5], s:0.95 },
    { head:[0.53,0.08,0.53,0.61,0.55], body:[-0.02,0.3,0.42,0.02,-0.66,-0.06,0.52], s:0.95 },
    { head:[0.5,0.08,0.5,0.58,0.52], body:[0.1,0.3,0.44,0.14,-0.7,0.06,0.54], s:0.95 },
    { head:[0.51,0.08,0.51,0.59,0.53], body:[0.08,0.3,0.44,0.12,-0.72,0.04,0.54], s:0.95 }
  ],
  fairy: [
    { head:[0.62,-0.08,0.56,0.72,0.68], body:[-0.42,0.18,0.52,-0.1,-0.62,-0.3,0.0], s:0.9 },
    { head:[0.66,0.1,0.48,0.78,0.72], body:[-0.02,0.3,0.4,0.05,-0.5,-0.05,0.42], s:0.9 },
    { head:[0.52,0.06,0.46,0.62,0.56], body:[0.3,0.16,0.3,0.32,-0.42,0.28,0.34], s:0.82 },
    { head:[0.56,0.12,0.44,0.68,0.62], body:[0.42,0.3,0.42,0.4,-0.62,0.36,0.5], s:0.95 },
    { head:[0.54,0.05,0.45,0.66,0.6], body:[0.52,0.22,0.34,0.5,-0.55,0.46,0.4], s:0.85 }
  ],
  dragon: [
    { head:[0.92,0.1,0.86,1.04,1.0], body:[-0.3,0.08,0.7,0.05,-0.72,-0.14,0.14], s:0.95 },
    { head:[0.52,0.1,0.52,0.6,0.54], body:[0.0,0.34,0.5,0.04,-0.8,-0.06,0.6], s:0.95 },
    { head:[0.48,0.1,0.48,0.56,0.5], body:[0.28,0.3,0.4,0.28,-0.6,0.24,0.52], s:0.9 },
    { head:[0.5,0.1,0.5,0.58,0.52], body:[0.42,0.36,0.46,0.4,-0.72,0.38,0.6], s:1.0 },
    { head:[0.49,0.1,0.49,0.57,0.51], body:[0.34,0.32,0.42,0.32,-0.64,0.3,0.54], s:0.92 }
  ]
};
function accAnchors(pet, stage){
  var A = ACC_ANCHORS[pet] || ACC_ANCHORS.turtle;
  return A[clamp(stage,1,5)-1];
}
function buildAccessory(acc, pet, stage){
  var A = accAnchors(pet, stage);
  var out = { head:null, body:null };
  if(!acc) return out;
  var egg = stage === 1;
  if(acc === "bow"){
    var bow = new THREE.Group();
    var pink = mat(0xff6fae, 0.5, 0);
    [-1,1].forEach(function(s){
      var wing = cone(bow, 0.15, 0.3, pink, s*0.16, 0, 0);
      wing.rotation.z = s*Math.PI/2;
      wing.scale.z = 0.55;
    });
    ball(bow, 0.085, mat(0xff4f96, 0.45, 0), 0, 0, 0.03);
    bow.position.set(0.34, A.head[0], 0.3);
    bow.rotation.z = -0.25;
    if(egg) out.body = bow; else out.head = bow;
  } else if(acc === "glasses"){
    var glasses = new THREE.Group();
    var frame = mat(0x2b2b3a, 0.35, 0.3);
    var lens = new THREE.MeshStandardMaterial({ color:0x22304a, roughness:0.12, metalness:0.4,
      transparent:true, opacity:0.82 });
    [-1,1].forEach(function(s){
      var ring = torus(glasses, 0.17, 0.034, frame, s*0.225, 0, 0);
      ring.castShadow = false;
      var glass = add(glasses, new THREE.CircleGeometry(0.16, 28), lens, s*0.225, 0, -0.01);
      glass.castShadow = false;
      var star = cone(glasses, 0.05, 0.1, mat(0xffd964, 0.3, 0.7), s*0.37, 0.13, 0.02);
      star.castShadow = false;
    });
    var bridge = cyl(glasses, 0.024, 0.024, 0.14, frame, 0, 0.05, 0);
    bridge.rotation.z = Math.PI/2;
    glasses.position.set(0, A.head[1], A.head[2]);
    if(egg) out.body = glasses; else out.head = glasses;
  } else if(acc === "scarf"){
    var scarf = new THREE.Group();
    var wrap = torus(scarf, A.body[2], 0.11, mat(0xff6b5e, 0.65, 0), 0, 0, 0);
    wrap.rotation.x = Math.PI/2 - 0.28;
    var stripe = torus(scarf, A.body[2], 0.115, mat(0xffd964, 0.65, 0), 0, 0.02, 0.1, Math.PI*0.7);
    stripe.rotation.x = Math.PI/2 - 0.28;
    stripe.rotation.z = 2.2;
    var tailEnd = add(scarf, new THREE.BoxGeometry(0.2, 0.42, 0.06), mat(0xff6b5e, 0.65, 0),
      0.3, -0.3, A.body[2] + 0.08);
    tailEnd.rotation.z = 0.18;
    scarf.position.set(0, A.body[0], A.body[1]);
    out.body = scarf;
  } else if(acc === "crown"){
    var crown = new THREE.Group();
    var gold = mat(0xf5b921, 0.28, 0.45);
    var band = cyl(crown, 0.27, 0.3, 0.17, gold, 0, 0, 0);
    band.material = gold;
    for(var i = 0; i < 6; i++){
      var a = i/6 * Math.PI*2;
      cone(crown, 0.075, 0.22, gold, Math.cos(a)*0.26, 0.18, Math.sin(a)*0.26);
      ball(crown, 0.04, mat(i % 2 ? 0xff6b8a : 0x4fd8ff, 0.2, 0.3),
        Math.cos(a)*0.29, 0.02, Math.sin(a)*0.29).castShadow = false;
    }
    crown.position.set(0, A.head[3], egg ? 0.05 : 0.26);
    crown.rotation.z = 0.12;
    if(egg) out.body = crown; else out.head = crown;
  } else if(acc === "cape"){
    var cape = new THREE.Group();
    var cloth = cone(cape, 0.95, 1.5, mat(0x7c5cd6, 0.7, 0), 0, 0, 0);
    cloth.scale.set(1.05, 1, 0.42);
    cloth.rotation.x = 0.5;
    ball(cape, 0.09, mat(0xffd964, 0.3, 0.7), 0, 0.55, 0.3).castShadow = false;
    cape.position.set(0, A.body[3], A.body[4]);
    out.body = cape;
  } else if(acc === "medal"){
    var medal = new THREE.Group();
    var ribbon = torus(medal, A.body[2] * 0.95, 0.045, mat(0xd94a3e, 0.6, 0), 0, 0.18, 0);
    ribbon.rotation.x = 1.25;
    var disc = cyl(medal, 0.17, 0.17, 0.05, mat(0xf5b921, 0.26, 0.45), 0, -0.22, egg ? 0.55 : 0.3);
    disc.rotation.x = Math.PI/2 - 0.25;
    var starM = cone(medal, 0.08, 0.06, mat(0xfff3bf, 0.3, 0.7), 0, -0.22, (egg ? 0.55 : 0.3) + 0.045);
    starM.rotation.x = Math.PI/2;
    medal.position.set(0, A.body[5], A.body[6]);
    out.body = medal;
  } else if(acc === "cap"){
    var cap = new THREE.Group();
    var top = ball(cap, 0.4, mat(0x2b2b3a, 0.55, 0), 0, 0, 0, 1.15, 0.32, 1.15);
    top.castShadow = false;
    var brim = add(cap, new THREE.BoxGeometry(0.92, 0.045, 0.92), mat(0x1e1e2a, 0.55, 0), 0, 0.1, 0);
    brim.rotation.y = Math.PI/4;
    var tassel = cyl(cap, 0.02, 0.02, 0.34, mat(0xf5b921, 0.5, 0.4), 0.42, -0.08, 0.3);
    tassel.rotation.z = 0.25;
    ball(cap, 0.05, mat(0xf5b921, 0.4, 0.5), 0.47, -0.26, 0.3).castShadow = false;
    cap.position.set(0, A.head[4], egg ? 0.05 : 0.28);
    cap.rotation.z = -0.08;
    if(egg) out.body = cap; else out.head = cap;
  }
  if(A.s !== 1){
    if(out.head) out.head.scale.setScalar(A.s);
    if(out.body) out.body.scale.setScalar(A.s);
  }
  return out;
}

/* ---------- particles ---------- */
function makePoints(n, size, color, opacity, additive){
  var geo = new THREE.BufferGeometry();
  var pos = new Float32Array(n*3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  var material = new THREE.PointsMaterial({
    size:size, map:spriteTexture(), color:color, transparent:true, opacity:opacity,
    depthWrite:false, sizeAttenuation:true,
    blending:additive ? THREE.AdditiveBlending : THREE.NormalBlending
  });
  var points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.castShadow = false;
  return { points:points, pos:pos, n:n };
}


/* ---------- ocean habitat (hero card + pet home) ----------
   Three depth layers so the turtle's roaming and the drag-rotate
   read as parallax: far (backdrop + light rays), mid (seabed,
   coral, seaweed, rocks, fish), near (foreground seaweed at the
   edges). Everything is low-poly and castShadow-free except the
   sand receiving the turtle's shadow. */
function oceanStar(parent, x, y, z, color, s){
  var star = new THREE.Shape();
  for(var i = 0; i < 10; i++){
    var a = i/10 * Math.PI*2 - Math.PI/2, rr = i % 2 ? 0.11 : 0.25;
    var px = Math.cos(a)*rr, py = Math.sin(a)*rr;
    if(i === 0) star.moveTo(px, py); else star.lineTo(px, py);
  }
  star.closePath();
  var sf = add(parent, new THREE.ExtrudeGeometry(star,
    { depth:0.07, bevelEnabled:true, bevelSize:0.03, bevelThickness:0.03 }),
    mat(color, 0.6, 0), x, y, z);
  sf.rotation.set(-Math.PI/2 + 0.18, 0, rand(0, 3));
  sf.scale.setScalar(s || 1);
  return sf;
}
function buildOcean(mode, bg){
  var th = bgTheme(bg);
  var hero = mode === "hero";
  var spread = hero ? 1.65 : 1;      /* hero card is wide and short */
  var far = new THREE.Group(), mid = new THREE.Group(), near = new THREE.Group();
  var i, x;

  var backdrop = new THREE.Mesh(new THREE.PlaneGeometry(hero ? 68 : 42, 19),
    new THREE.MeshBasicMaterial({ map:backdropTexture(bg), fog:false }));
  backdrop.position.set(0, 1.7, -8.5);
  backdrop.castShadow = false;
  far.add(backdrop);

  var rays = [];
  for(i = 0; i < 5; i++){
    var ray = new THREE.Mesh(new THREE.PlaneGeometry(0.6 + (i % 2)*0.4, 8.5),
      new THREE.MeshBasicMaterial({ color:th.ray, transparent:true,
        opacity:(hero ? 0.07 : 0.11) * th.rayO, blending:THREE.AdditiveBlending,
        depthWrite:false, fog:false, side:THREE.DoubleSide }));
    ray.position.set(-3.4*spread + i*1.7*spread, 2.3, -4.4);
    ray.rotation.z = 0.38;
    ray.castShadow = false;
    far.add(ray);
    rays.push({ mesh:ray, baseX:ray.position.x, baseO:ray.material.opacity, phase:i*1.37 });
  }

  /* sandy seabed with gentle dunes */
  var sandGeo = new THREE.CircleGeometry(10.5, 52);
  var posAttr = sandGeo.attributes.position;
  for(i = 0; i < posAttr.count; i++){
    var vx = posAttr.getX(i), vy = posAttr.getY(i);
    var vr = Math.hypot(vx, vy);
    posAttr.setZ(i, Math.sin(vx*0.65) * Math.cos(vy*0.55) * 0.13 * clamp(vr/4, 0, 1));
  }
  sandGeo.computeVertexNormals();
  var seabed = new THREE.Mesh(sandGeo,
    new THREE.MeshStandardMaterial({ map:sandTexture(), color:th.sand, roughness:0.95, metalness:0 }));
  seabed.rotation.x = -Math.PI/2;
  seabed.position.set(0, hero ? -1.2 : -1.12, -1.4);
  seabed.scale.set(hero ? 2.3 : 1.55, 1, 1);
  seabed.receiveShadow = true;
  seabed.castShadow = false;
  mid.add(seabed);

  /* rocks */
  var rockMat = mat(th.rock, 0.85, 0);
  [[-3.4,-2.3,0.55],[3.6,-2.5,0.66],[-2.2,-1.5,0.34],[2.5,-1.3,0.3],[0.8,-3.0,0.44],[-5.2,-2.0,0.5],[5.4,-2.2,0.58]]
    .forEach(function(r){
      var rock = add(mid, new THREE.DodecahedronGeometry(r[2], 0), rockMat,
        r[0]*spread, (hero ? -1.2 : -1.12) + r[2]*0.32, r[1]);
      rock.scale.y = 0.62;
      rock.rotation.set(rand(0,3), rand(0,3), rand(0,3));
    });

  /* coral clusters */
  [[-3.1,-2.1,1.15],[3.2,-2.2,1.05],[-1.7,-2.8,0.85],
   [1.9,-2.9,0.8],[4.7,-1.6,0.9],[-4.8,-1.7,0.95]]
    .forEach(function(cfg, ci){
      coral(mid, cfg[0]*spread, (hero ? -1.2 : -1.12) + 0.04, cfg[1], th.coral[ci % th.coral.length], cfg[2], rand(-0.3, 0.3));
    });

  /* seaweed: blades on base pivots so they sway from the sand */
  var weed = [];
  function weedCluster(parent, wx, wz, hBase){
    for(var b = 0; b < 2; b++){
      var pivot = new THREE.Group();
      pivot.position.set(wx + b*0.22 - 0.11, hero ? -1.2 : -1.12, wz + b*0.14);
      var h = hBase * rand(0.8, 1.2);
      var blade = cone(pivot, 0.085, h, mat(b ? th.weed[0] : th.weed[1], 0.65, 0), 0, h/2, 0);
      blade.scale.z = 0.38;
      parent.add(pivot);
      weed.push({ pivot:pivot, phase:rand(0, 6.28), base:rand(-0.08, 0.08) });
    }
  }
  [[-2.7,-2.0,1.25],[2.85,-2.1,1.35],[-4.2,-2.6,1.5],[4.35,-2.7,1.45],[-0.95,-3.1,1.1],[1.15,-3.2,1.05]]
    .forEach(function(w){ weedCluster(mid, w[0]*spread, w[1], w[2]); });
  /* foreground blades at the edges for near parallax (never centre) */
  weedCluster(near, -2.35*spread, 1.25, 0.8);
  weedCluster(near, 2.45*spread, 1.3, 0.72);

  /* shells + starfish on the sand */
  [[-1.5,-0.7,0xffe3c2],[1.7,-0.85,0xffd9e8],[-3.9,-1.1,0xfff1e0],[4.1,-1.0,0xffe3c2],[0.2,-1.5,0xffd9e8]]
    .forEach(function(sh){
      ball(mid, 0.15, mat(sh[2], 0.5, 0.05), sh[0]*spread,
        (hero ? -1.2 : -1.12) + 0.05, sh[1], 1.05, 0.5, 0.85);
    });
  oceanStar(mid, -2.35*spread, (hero ? -1.2 : -1.12) + 0.06, -0.75, 0xff9d5c, 0.9);
  oceanStar(mid, 3.05*spread, (hero ? -1.2 : -1.12) + 0.06, -0.95, 0x8fd66a, 0.8);

  /* small fish cruising the back layer */
  var fish = [];
  var fishCols = [0xffa53c, 0x4fc3e8, 0xffd166, 0xff8fa8, 0x7de08a, 0xb48ce8];
  var fishCount = hero ? 5 : 6;
  for(i = 0; i < fishCount; i++){
    var fg = new THREE.Group();
    var fm = mat(fishCols[i % fishCols.length], 0.45, 0.08);
    ball(fg, 0.15, fm, 0, 0, 0, 1.7, 0.72, 0.42);
    var tailFin = cone(fg, 0.14, 0.28, fm, -0.32, 0, 0);
    tailFin.rotation.z = -Math.PI/2;
    tailFin.scale.z = 0.28;
    var dorsal = cone(fg, 0.08, 0.16, fm, -0.02, 0.13, 0);
    dorsal.scale.z = 0.3;
    ball(fg, 0.028, mat(0x1c2b33, 0.4, 0), 0.17, 0.04, 0.055).castShadow = false;
    ball(fg, 0.028, mat(0x1c2b33, 0.4, 0), 0.17, 0.04, -0.055).castShadow = false;
    var dir = i % 2 ? -1 : 1;
    var fy = rand(0.35, 1.25), fz = rand(-3.4, -2.2);
    fg.position.set(rand(-5, 5) * spread, fy, fz);
    fg.scale.setScalar(rand(0.8, 1.25));
    mid.add(fg);
    fish.push({ g:fg, tail:tailFin, dir:dir, speed:rand(0.45, 0.85),
                baseY:fy, phase:rand(0, 6.28), range:6 });
  }

  /* ---- theme set dressing ---- */
  var sandY = hero ? -1.2 : -1.12;
  if(bg === "coral"){
    [[-2.2,-1.4,1.3],[2.4,-1.5,1.25],[-4.1,-2.4,1.1],[4.2,-2.5,1.15],[0.1,-3.1,1.0]]
      .forEach(function(cfg, ci){
        coral(mid, cfg[0]*spread, sandY + 0.04, cfg[1], th.coral[(ci + 2) % th.coral.length], cfg[2], rand(-0.35, 0.35));
      });
    [[-1.4,-1.1],[1.6,-1.2],[-3.4,-1.3],[3.5,-1.35]].forEach(function(p, ci){
      ball(mid, 0.17, mat(th.coral[ci % th.coral.length], 0.55, 0, { emissive:th.coral[ci % th.coral.length] }),
        p[0]*spread, sandY + 0.1, p[1], 1.15, 0.62, 1.15);
    });
  } else if(bg === "deep"){
    /* glowing jellyfish drifting in the back layer */
    [[-2.6,0.9,-3.1,0x9fd8ff],[2.2,1.25,-3.4,0xc9a7eb],[0.4,1.5,-3.8,0x7de8d8],[-4.4,0.5,-2.8,0xffa8d8],[4.5,0.7,-3.0,0x9fd8ff]]
      .forEach(function(j){
        var jg = new THREE.Group();
        jg.position.set(j[0]*spread, j[1], j[2]);
        var dome = ball(jg, 0.34, new THREE.MeshBasicMaterial({ color:j[3], transparent:true, opacity:0.5,
          blending:THREE.AdditiveBlending, depthWrite:false, fog:false }), 0, 0, 0, 1, 0.78, 1);
        dome.castShadow = false;
        for(var t2 = -2; t2 <= 2; t2++){
          var tent = cyl(jg, 0.016, 0.008, 0.62,
            new THREE.MeshBasicMaterial({ color:j[3], transparent:true, opacity:0.55,
              blending:THREE.AdditiveBlending, depthWrite:false, fog:false }),
            t2 * 0.11, -0.42, 0);
          tent.rotation.z = t2 * 0.09;
          tent.castShadow = false;
        }
        far.add(jg);
      });
    /* plankton sparkles */
    for(var pi = 0; pi < 26; pi++){
      var dot = ball(far, 0.03, new THREE.MeshBasicMaterial({ color:0xbff3ff, transparent:true,
        opacity:0.75, blending:THREE.AdditiveBlending, depthWrite:false, fog:false }),
        rand(-5.4, 5.4)*spread, rand(-0.6, 1.9), rand(-4.2, -2.4));
      dot.castShadow = false;
    }
  } else if(bg === "wreck"){
    var wood = mat(0x7a5230, 0.85, 0), woodD = mat(0x5b3d22, 0.9, 0);
    var ship = new THREE.Group();
    ship.position.set(-2.9*spread, sandY + 0.34, -2.7);
    ship.rotation.z = 0.16; ship.rotation.y = 0.35;
    var hull = add(ship, new THREE.BoxGeometry(2.5, 0.72, 0.92), wood, 0, 0, 0);
    hull.scale.set(1, 1, 1);
    add(ship, new THREE.BoxGeometry(2.7, 0.16, 1.02), woodD, 0, 0.42, 0);
    var bow = cone(ship, 0.46, 0.95, wood, 1.62, 0.02, 0);
    bow.rotation.z = -Math.PI/2; bow.scale.z = 0.95;
    cyl(ship, 0.055, 0.07, 2.1, woodD, -0.25, 1.35, 0);
    var sail = add(ship, new THREE.PlaneGeometry(0.95, 1.05),
      new THREE.MeshStandardMaterial({ color:0xf3e6c8, roughness:0.9, side:THREE.DoubleSide }),
      -0.25, 1.5, 0.02);
    sail.rotation.z = 0.1;
    mid.add(ship);
    /* treasure chest + spilled coins, right side */
    var chest = new THREE.Group();
    chest.position.set(2.75*spread, sandY + 0.2, -1.85);
    chest.rotation.y = -0.4;
    add(chest, new THREE.BoxGeometry(0.86, 0.46, 0.58), woodD, 0, 0, 0);
    var lid = add(chest, new THREE.CylinderGeometry(0.3, 0.3, 0.86, 18, 1, false, 0, Math.PI),
      wood, 0, 0.23, 0);
    lid.rotation.z = Math.PI/2; lid.rotation.y = Math.PI/2;
    add(chest, new THREE.BoxGeometry(0.14, 0.2, 0.06), mat(0xf5b921, 0.35, 0.45), 0, 0.12, 0.31);
    mid.add(chest);
    for(var ci2 = 0; ci2 < 9; ci2++)
      goldCoin(mid, (2.75 + rand(-0.75, 0.75))*spread, sandY + 0.07, -1.45 + rand(-0.25, 0.3),
        Math.PI/2 + rand(-0.4, 0.4), rand(0, 3));
    var anchorM = mat(0x4a5a68, 0.6, 0.35);
    var anch = new THREE.Group();
    anch.position.set(4.35*spread, sandY + 0.42, -2.3);
    anch.rotation.z = 0.5;
    cyl(anch, 0.045, 0.045, 0.95, anchorM, 0, 0, 0);
    var ring = torus(anch, 0.13, 0.035, anchorM, 0, 0.56, 0);
    ring.castShadow = false;
    var arms = torus(anch, 0.42, 0.045, anchorM, 0, -0.28, 0, Math.PI);
    arms.rotation.z = Math.PI;
    mid.add(anch);
  } else if(bg === "palace"){
    var pillarM = mat(0xd94a3e, 0.55, 0), goldM = mat(0xf5b921, 0.35, 0.4);
    [-3.3, -1.65, 1.65, 3.3].forEach(function(px){
      cyl(mid, 0.17, 0.2, 2.5, pillarM, px*spread, sandY + 1.25, -3.1);
      cyl(mid, 0.27, 0.27, 0.18, goldM, px*spread, sandY + 2.55, -3.1);
      cyl(mid, 0.3, 0.34, 0.22, goldM, px*spread, sandY + 0.11, -3.1);
    });
    var beam = add(mid, new THREE.BoxGeometry(7.6*spread, 0.3, 0.42), pillarM, 0, sandY + 2.78, -3.1);
    beam.castShadow = false;
    var roof = cone(mid, 1.5, 0.75, mat(0x1d7a6d, 0.6, 0), 0, sandY + 3.3, -3.1);
    roof.scale.set(2.6*spread, 1, 0.55);
    roof.rotation.y = Math.PI/4;
    [-2.45, 0, 2.45].forEach(function(lx){
      var lant = ball(mid, 0.21, mat(0xffd964, 0.4, 0, { emissive:0xffb921 }),
        lx*spread, sandY + 2.28, -2.95, 1, 1.18, 1);
      lant.castShadow = false;
      cyl(mid, 0.02, 0.02, 0.34, goldM, lx*spread, sandY + 2.62, -2.95);
    });
    [[-4.5,-2.2],[4.5,-2.2]].forEach(function(p, ci){
      coral(mid, p[0]*spread, sandY + 0.04, p[1], th.coral[ci % th.coral.length], 1.05, rand(-0.3, 0.3));
    });
  }

  [far, mid, near].forEach(function(layer){
    layer.traverse(function(o){ o.castShadow = false; });
  });
  seabed.receiveShadow = true;
  return { far:far, mid:mid, near:near, rays:rays, weed:weed, fish:fish };
}

/* ---------- 🌿 forest habitat (fairy home + hero) ---------- */
function forestBackdropTexture(bg){
  var v = habitatVariant(bg);
  var cacheKey = "forestBackdrop-" + (v ? bg : "forest");
  if(texCache[cacheKey]) return texCache[cacheKey];
  var c = makeCanvas(512,256), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,256);
  var stops = v ? v.stops : ["#eaffd8","#a8dc9a","#4a9e57","#1e5c33"];
  grad.addColorStop(0,stops[0]); grad.addColorStop(0.35,stops[1]);
  grad.addColorStop(0.7,stops[2]); grad.addColorStop(1,stops[3]);
  g.fillStyle = grad; g.fillRect(0,0,512,256);
  var glow = g.createRadialGradient(256,10,8,256,10,190);
  glow.addColorStop(0,"rgba(255,250,200,.75)"); glow.addColorStop(1,"rgba(255,250,200,0)");
  g.fillStyle = glow; g.fillRect(0,0,512,200);
  /* distant tree silhouettes */
  g.fillStyle = v ? v.sil : "rgba(20,80,40,.4)";
  for(var i = 0; i < 11; i++){
    var tx = 12 + i*48 + (i % 3)*9, th = 92 + (i % 4)*22;
    g.fillRect(tx - 5, 256 - th, 10, th);
    g.beginPath(); g.arc(tx, 256 - th - 16, 34 + (i % 3)*9, 0, Math.PI*2); g.fill();
    g.beginPath(); g.arc(tx - 26, 256 - th + 8, 24, 0, Math.PI*2); g.fill();
    g.beginPath(); g.arc(tx + 26, 256 - th + 10, 26, 0, Math.PI*2); g.fill();
  }
  g.fillStyle = "rgba(14,60,30,.5)";
  g.beginPath(); g.ellipse(80, 262, 190, 52, 0, Math.PI, Math.PI*2); g.fill();
  g.beginPath(); g.ellipse(430, 264, 210, 60, 0, Math.PI, Math.PI*2); g.fill();
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache[cacheKey] = tex;
  return tex;
}
function grassTexture(){
  if(texCache.grass) return texCache.grass;
  var c = makeCanvas(512,512), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,512);
  grad.addColorStop(0,"#5cb85e"); grad.addColorStop(1,"#2e7d46");
  g.fillStyle = grad; g.fillRect(0,0,512,512);
  for(var i = 0; i < 2600; i++){
    g.strokeStyle = Math.random() < 0.5 ? "rgba(20,90,40,.35)" : "rgba(170,240,150,.3)";
    g.lineWidth = 2;
    var x = Math.random()*512, y = Math.random()*512;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random()*6 - 3), y - 5 - Math.random()*7); g.stroke();
  }
  for(var f = 0; f < 46; f++){
    g.fillStyle = ["rgba(255,183,217,.8)","rgba(255,246,200,.85)","rgba(255,255,255,.8)"][f % 3];
    g.beginPath(); g.arc(Math.random()*512, Math.random()*512, 2.6, 0, Math.PI*2); g.fill();
  }
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  texCache.grass = tex;
  return tex;
}
function buildForest(mode, bg){
  var variant = habitatVariant(bg);
  var hero = mode === "hero";
  var spread = hero ? 1.65 : 1;
  var groundY = hero ? -1.2 : -1.12;
  var far = new THREE.Group(), mid = new THREE.Group(), near = new THREE.Group();
  var i;
  var backdrop = new THREE.Mesh(new THREE.PlaneGeometry(hero ? 68 : 42, 19),
    new THREE.MeshBasicMaterial({ map:forestBackdropTexture(bg), fog:false }));
  backdrop.position.set(0, 1.7, -8.5);
  backdrop.castShadow = false;
  far.add(backdrop);
  var rays = [];
  for(i = 0; i < 5; i++){
    var ray = new THREE.Mesh(new THREE.PlaneGeometry(0.55 + (i % 2)*0.4, 8.5),
      new THREE.MeshBasicMaterial({ color:variant ? variant.ray : 0xfff6c8, transparent:true,
        opacity:hero ? 0.1 : 0.15, blending:THREE.AdditiveBlending,
        depthWrite:false, fog:false, side:THREE.DoubleSide }));
    ray.position.set(-3.2*spread + i*1.6*spread, 2.3, -4.2);
    ray.rotation.z = 0.34;
    ray.castShadow = false;
    far.add(ray);
    rays.push({ mesh:ray, baseX:ray.position.x, baseO:ray.material.opacity, phase:i*1.37 });
  }
  var groundGeo = new THREE.CircleGeometry(10.5, 52);
  var posAttr = groundGeo.attributes.position;
  for(i = 0; i < posAttr.count; i++){
    var vx = posAttr.getX(i), vy = posAttr.getY(i);
    var vr = Math.hypot(vx, vy);
    posAttr.setZ(i, Math.sin(vx*0.6) * Math.cos(vy*0.5) * 0.11 * clamp(vr/4, 0, 1));
  }
  groundGeo.computeVertexNormals();
  var ground = new THREE.Mesh(groundGeo,
    new THREE.MeshStandardMaterial({ map:grassTexture(), color:variant ? variant.ground : 0xffffff, roughness:0.95, metalness:0 }));
  ground.rotation.x = -Math.PI/2;
  ground.position.set(0, groundY, -1.4);
  ground.scale.set(hero ? 2.3 : 1.55, 1, 1);
  ground.receiveShadow = true;
  ground.castShadow = false;
  mid.add(ground);
  /* trees: trunk + layered canopy */
  function tree(parent, tx, tz, s, tint){
    var g = new THREE.Group();
    g.position.set(tx, groundY, tz);
    var trunk = cyl(g, 0.14*s, 0.24*s, 1.7*s, mat(0x6b4a2f, 0.9, 0), 0, 0.85*s, 0);
    trunk.rotation.z = rand(-0.06, 0.06);
    [[0,2.05,0,0.85],[-0.5,1.7,0.1,0.6],[0.52,1.78,-0.08,0.64],[0.05,2.5,-0.15,0.58]]
      .forEach(function(cp, ci){
        ball(g, cp[3]*s, mat(ci % 2 ? tint : (variant ? variant.canopy[(ci + 1) % variant.canopy.length] : 0x2e8a46), 0.75, 0),
          cp[0]*s, cp[1]*s, cp[2]*s, 1.1, 0.9, 1.05);
      });
    parent.add(g);
    return g;
  }
  [[-3.6,-2.6,1.15,0x43b45f],[3.7,-2.7,1.25,0x35a852],[-2.1,-3.3,0.95,0x5cb85e],
   [2.3,-3.4,1.0,0x43b45f],[-5.3,-2.2,1.35,0x2e9e57],[5.5,-2.3,1.3,0x35a852],
   [0.2,-3.9,1.1,0x2e8a46]].forEach(function(t, ti){
    tree(mid, t[0]*spread, t[1], t[2], variant ? variant.canopy[ti % variant.canopy.length] : t[3]);
  });
  /* mushroom clusters + flowers + rocks + stump */
  function mushroom(parent, mx, mz, s){
    var g = new THREE.Group();
    g.position.set(mx, groundY, mz);
    cyl(g, 0.07*s, 0.1*s, 0.3*s, mat(0xfdf3dd, 0.7, 0), 0, 0.15*s, 0);
    var cap = ball(g, 0.24*s, mat(0xe86a5e, 0.55, 0), 0, 0.34*s, 0, 1, 0.62, 1);
    ball(cap, 0.05, mat(0xffffff, 0.6, 0), 0.35, 0.6, 0.55).castShadow = false;
    ball(cap, 0.04, mat(0xffffff, 0.6, 0), -0.42, 0.52, 0.3).castShadow = false;
    ball(cap, 0.035, mat(0xffffff, 0.6, 0), 0.05, 0.72, -0.4).castShadow = false;
    parent.add(g);
  }
  [[-2.6,-1.5,1.1],[-2.3,-1.35,0.75],[2.8,-1.6,1.2],[3.15,-1.4,0.8],[-4.4,-1.9,0.95],[4.6,-1.95,1.0]]
    .forEach(function(m){ mushroom(mid, m[0]*spread, m[1], m[2]); });
  var flowerCols = variant ? variant.flower : [0xff8fb8, 0xffd964, 0xffffff, 0xb48ce8, 0xffa8c8];
  for(i = 0; i < 22; i++){
    var fx = rand(-4.6, 4.6)*spread, fz = rand(-2.4, -0.5);
    cyl(mid, 0.016, 0.02, 0.22, mat(0x2e7d46, 0.7, 0), fx, groundY + 0.11, fz).castShadow = false;
    flower(mid, fx, groundY + 0.26, fz, 0.62, flowerCols[i % flowerCols.length], 0xffd964)
      .rotation.x = -0.5;
  }
  [[-1.6,-1.1,0.3],[1.9,-1.25,0.36],[-3.9,-1.5,0.42],[4.2,-1.45,0.4]].forEach(function(r){
    var rock = add(mid, new THREE.DodecahedronGeometry(r[2], 0), mat(0x8a9a8a, 0.9, 0),
      r[0]*spread, groundY + r[2]*0.35, r[1]);
    rock.scale.y = 0.65;
    rock.rotation.set(rand(0,3), rand(0,3), 0);
    ball(mid, r[2]*0.7, mat(0x4a9e57, 0.85, 0), r[0]*spread, groundY + r[2]*0.62, r[1],
      1.1, 0.35, 1).castShadow = false;
  });
  var stump = cyl(mid, 0.42, 0.5, 0.5, mat(0x7a5230, 0.9, 0), -3.3*spread, groundY + 0.25, -2.0);
  var stumpTop = cyl(mid, 0.4, 0.4, 0.05, mat(0xd8b878, 0.85, 0), -3.3*spread, groundY + 0.52, -2.0);
  stumpTop.castShadow = false;
  /* grass tufts sway like the ocean seaweed */
  var weed = [];
  function tuft(parent, tx, tz, hBase){
    for(var b = 0; b < 3; b++){
      var pivot = new THREE.Group();
      pivot.position.set(tx + (b - 1)*0.14, groundY, tz + b*0.07);
      var h = hBase * rand(0.8, 1.25);
      var blade = leafMesh(pivot, h, 0.075, b % 2 ? 0x43b45f : 0x2e9e57, 0, 0, 0);
      blade.rotation.z = (b - 1)*0.3;
      parent.add(pivot);
      weed.push({ pivot:pivot, phase:rand(0, 6.28), base:rand(-0.06, 0.06) });
    }
  }
  [[-2.9,-1.9,0.75],[3.0,-2.0,0.8],[-4.5,-2.4,0.9],[4.6,-2.5,0.85],[-1.1,-2.9,0.65],[1.3,-3.0,0.6],
   [-1.9,-0.9,0.5],[2.2,-0.95,0.52]].forEach(function(t){ tuft(mid, t[0]*spread, t[1], t[2]); });
  tuft(near, -2.5*spread, 1.25, 0.62);
  tuft(near, 2.6*spread, 1.3, 0.56);
  /* fireflies drifting in the back layer */
  var fireflies = makePoints(hero ? 30 : 38, 0.13, variant ? variant.points : 0xffe66d, 0.95, true);
  var ffSeed = [];
  for(i = 0; i < fireflies.n; i++)
    ffSeed.push({ x:rand(-5.2, 5.2)*spread, y:rand(-0.7, 1.7), z:rand(-3.6, -1.2),
                  ph:rand(0, 6.28), sp:rand(0.5, 1.1) });
  mid.add(fireflies.points);
  [far, mid, near].forEach(function(layer){
    layer.traverse(function(o){ o.castShadow = false; });
  });
  ground.receiveShadow = true;
  return { far:far, mid:mid, near:near, rays:rays, weed:weed, fish:[],
           points:{ pts:fireflies, seed:ffSeed, kind:"firefly" }, glow:null, lavaMats:[] };
}

/* ---------- 🔥 volcano habitat (dragon home + hero) ---------- */
function volcanoBackdropTexture(bg){
  var v = habitatVariant(bg);
  var cacheKey = "volcanoBackdrop-" + (v ? bg : "volcano");
  if(texCache[cacheKey]) return texCache[cacheKey];
  var c = makeCanvas(512,256), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,256);
  var stops = v ? v.stops : ["#2a1626","#6e2430","#c94a2a","#5c2418"];
  grad.addColorStop(0,stops[0]); grad.addColorStop(0.4,stops[1]);
  grad.addColorStop(0.72,stops[2]); grad.addColorStop(1,stops[3]);
  g.fillStyle = grad; g.fillRect(0,0,512,256);
  var glow = g.createRadialGradient(256,150,8,256,150,210);
  glow.addColorStop(0, v ? v.glow : "rgba(255,170,70,.8)"); glow.addColorStop(1,"rgba(255,120,40,0)");
  g.fillStyle = glow; g.fillRect(0,0,512,256);
  /* the volcano */
  g.fillStyle = "rgba(46,26,30,.92)";
  g.beginPath();
  g.moveTo(120, 256); g.lineTo(222, 96); g.lineTo(290, 96); g.lineTo(392, 256);
  g.closePath(); g.fill();
  g.fillStyle = "#ffb35c";
  g.beginPath(); g.ellipse(256, 97, 36, 8, 0, 0, Math.PI*2); g.fill();
  g.strokeStyle = "rgba(255,140,50,.95)"; g.lineWidth = 7; g.lineCap = "round";
  g.beginPath(); g.moveTo(244, 100); g.quadraticCurveTo(228, 160, 206, 226); g.stroke();
  g.beginPath(); g.moveTo(272, 100); g.quadraticCurveTo(292, 158, 318, 222); g.stroke();
  g.lineWidth = 4;
  g.beginPath(); g.moveTo(256, 102); g.quadraticCurveTo(252, 170, 262, 240); g.stroke();
  /* smoke */
  g.fillStyle = "rgba(60,44,52,.55)";
  [[256,66,44],[226,44,34],[292,40,38],[256,20,30]].forEach(function(s){
    g.beginPath(); g.arc(s[0], s[1], s[2], 0, Math.PI*2); g.fill();
  });
  /* side peaks */
  g.fillStyle = "rgba(36,20,26,.85)";
  g.beginPath(); g.moveTo(-20,256); g.lineTo(70,150); g.lineTo(150,256); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(370,256); g.lineTo(452,142); g.lineTo(532,256); g.closePath(); g.fill();
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache[cacheKey] = tex;
  return tex;
}
function basaltTexture(){
  if(texCache.basalt) return texCache.basalt;
  var c = makeCanvas(512,512), g = c.getContext("2d");
  var grad = g.createLinearGradient(0,0,0,512);
  grad.addColorStop(0,"#4a3436"); grad.addColorStop(1,"#2c1e22");
  g.fillStyle = grad; g.fillRect(0,0,512,512);
  for(var i = 0; i < 900; i++){
    g.fillStyle = Math.random() < 0.5 ? "rgba(20,12,14,.4)" : "rgba(140,100,90,.25)";
    g.beginPath();
    g.arc(Math.random()*512, Math.random()*512, 1 + Math.random()*3, 0, Math.PI*2);
    g.fill();
  }
  /* glowing lava cracks */
  for(var k = 0; k < 16; k++){
    var x = Math.random()*512, y = Math.random()*512;
    g.strokeStyle = "rgba(255,122,42,.9)"; g.lineWidth = 3.4; g.lineCap = "round";
    g.shadowColor = "#ff7a2a"; g.shadowBlur = 9;
    g.beginPath(); g.moveTo(x, y);
    for(var seg = 0; seg < 4; seg++){
      x += (Math.random()*70 - 35); y += (Math.random()*70 - 20);
      g.lineTo(x, y);
    }
    g.stroke();
    g.shadowBlur = 0;
  }
  var tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  texCache.basalt = tex;
  return tex;
}
function buildVolcano(mode, bg){
  var variant = habitatVariant(bg);
  var hero = mode === "hero";
  var spread = hero ? 1.65 : 1;
  var groundY = hero ? -1.2 : -1.12;
  var far = new THREE.Group(), mid = new THREE.Group(), near = new THREE.Group();
  var i;
  var backdrop = new THREE.Mesh(new THREE.PlaneGeometry(hero ? 68 : 42, 19),
    new THREE.MeshBasicMaterial({ map:volcanoBackdropTexture(bg), fog:false }));
  backdrop.position.set(0, 1.7, -8.5);
  backdrop.castShadow = false;
  far.add(backdrop);
  var groundGeo = new THREE.CircleGeometry(10.5, 52);
  var posAttr = groundGeo.attributes.position;
  for(i = 0; i < posAttr.count; i++){
    var vx = posAttr.getX(i), vy = posAttr.getY(i);
    var vr = Math.hypot(vx, vy);
    posAttr.setZ(i, Math.sin(vx*0.7) * Math.cos(vy*0.6) * 0.1 * clamp(vr/4, 0, 1));
  }
  groundGeo.computeVertexNormals();
  var ground = new THREE.Mesh(groundGeo,
    new THREE.MeshStandardMaterial({ map:basaltTexture(), color:variant ? variant.ground : 0xffffff, roughness:0.95, metalness:0,
      emissive:variant ? variant.lava : 0xff5a12, emissiveIntensity:0.14, emissiveMap:basaltTexture() }));
  ground.rotation.x = -Math.PI/2;
  ground.position.set(0, groundY, -1.4);
  ground.scale.set(hero ? 2.3 : 1.55, 1, 1);
  ground.receiveShadow = true;
  ground.castShadow = false;
  mid.add(ground);
  /* lava pools with pulsing glow */
  var lavaMats = [];
  function lavaPool(px, pz, r){
    var lm = new THREE.MeshStandardMaterial({ color:variant ? variant.lava : 0xff7a2a, roughness:0.35, metalness:0,
      emissive:variant ? variant.lava : 0xff5a12, emissiveIntensity:1.5 });
    lavaMats.push(lm);
    var pool = add(mid, new THREE.CircleGeometry(r, 30), lm, px, groundY + 0.035, pz);
    pool.rotation.x = -Math.PI/2;
    pool.scale.y = 0.72;
    pool.castShadow = false;
    var core = add(mid, new THREE.CircleGeometry(r*0.55, 24),
      new THREE.MeshBasicMaterial({ color:0xffd964 }), px, groundY + 0.05, pz);
    core.rotation.x = -Math.PI/2;
    core.scale.y = 0.72;
    core.castShadow = false;
    for(var ri = 0; ri < 7; ri++){
      var ra = ri/7 * Math.PI*2;
      var rimRock = add(mid, new THREE.DodecahedronGeometry(r*0.2, 0), mat(0x3a2a2e, 0.92, 0),
        px + Math.cos(ra)*r*1.02, groundY + r*0.08, pz + Math.sin(ra)*r*0.74);
      rimRock.scale.y = 0.6;
    }
  }
  lavaPool(-3.1*spread, -1.9, 0.85);
  lavaPool(3.3*spread, -2.1, 0.95);
  lavaPool(0.4*spread, -3.2, 0.7);
  /* rock spires + boulders */
  [[-4.2,-2.8,1.9],[4.4,-2.9,2.1],[-2.4,-3.5,1.4],[2.6,-3.6,1.5],[-5.6,-2.2,1.6],[5.8,-2.3,1.7]]
    .forEach(function(sp){
      var spire = cone(mid, 0.42, sp[2], mat(0x46323a, 0.92, 0),
        sp[0]*spread, groundY + sp[2]/2 - 0.1, sp[1]);
      spire.rotation.z = rand(-0.1, 0.1);
      spire.scale.z = 0.8;
    });
  [[-1.8,-1.3,0.4],[2.0,-1.45,0.46],[-4.7,-1.6,0.5],[4.9,-1.65,0.44],[0.9,-2.6,0.34]]
    .forEach(function(r){
      var rock = add(mid, new THREE.DodecahedronGeometry(r[2], 0), mat(0x4a3436, 0.92, 0),
        r[0]*spread, groundY + r[2]*0.36, r[1]);
      rock.scale.y = 0.68;
      rock.rotation.set(rand(0,3), rand(0,3), 0);
    });
  /* glowing crystals */
  [[-2.7,-1.5],[2.9,-1.65],[-4.9,-2.1],[5.1,-2.15]].forEach(function(p, ci){
    for(var k = 0; k < 3; k++){
      var crystal = add(mid, new THREE.OctahedronGeometry(0.16 - k*0.035),
        mat(variant ? variant.crystal : 0xffa53c, 0.2, 0.1, { emissive:variant ? variant.lava : 0xff7a2a, emissiveIntensity:1.2 }),
        (p[0] + (k - 1)*0.17)*spread, groundY + 0.2 - k*0.045, p[1] + (k % 2)*0.1);
      crystal.scale.y = 1.9;
      crystal.rotation.z = (k - 1)*0.4;
      crystal.castShadow = false;
    }
  });
  /* charred trees */
  [[-3.8,-2.5],[4.0,-2.6]].forEach(function(p){
    var trunk = cyl(mid, 0.07, 0.14, 1.5, mat(0x2c1e22, 0.95, 0), p[0]*spread, groundY + 0.75, p[1]);
    trunk.rotation.z = p[0] > 0 ? -0.12 : 0.14;
    [-1,1].forEach(function(s){
      var branch = cyl(mid, 0.03, 0.055, 0.8, mat(0x2c1e22, 0.95, 0),
        (p[0] + s*0.28)*spread, groundY + 1.55, p[1]);
      branch.rotation.z = s*-0.85;
    });
  });
  /* near foreground rocks at the edges */
  [[-2.55,1.25,0.42],[2.65,1.3,0.38]].forEach(function(r){
    var rock = add(near, new THREE.DodecahedronGeometry(r[2], 0), mat(0x3a2a2e, 0.92, 0),
      r[0]*spread, groundY + r[2]*0.3, r[1]);
    rock.scale.y = 0.62;
  });
  /* rising embers */
  var embers = makePoints(hero ? 34 : 42, 0.11, variant ? variant.points : 0xffb35c, 0.95, true);
  var emSeed = [];
  for(i = 0; i < embers.n; i++)
    emSeed.push({ x:rand(-5.2, 5.2)*spread, y:rand(-1, 1.9), z:rand(-3.6, -0.8),
                  ph:rand(0, 6.28), sp:rand(0.35, 0.8) });
  mid.add(embers.points);
  var glow = new THREE.PointLight(variant ? variant.lava : 0xff7a2a, 5, 11, 1.6);
  glow.position.set(0, -0.4, -2.6);
  mid.add(glow);
  [far, mid, near].forEach(function(layer){
    layer.traverse(function(o){ o.castShadow = false; });
  });
  ground.receiveShadow = true;
  return { far:far, mid:mid, near:near, rays:[], weed:[], fish:[],
           points:{ pts:embers, seed:emSeed, kind:"ember" }, glow:glow, lavaMats:lavaMats };
}
function buildHabitat(mode, pet, bg){
  if(pet === "fairy") return buildForest(mode, bg);
  if(pet === "dragon") return buildVolcano(mode, bg);
  var oc = buildOcean(mode, bg);
  oc.points = null; oc.glow = null; oc.lavaMats = [];
  return oc;
}
function habitatFog(pet, bg){
  var v = habitatVariant(bg);
  if(v) return v.fog;
  if(pet === "fairy") return 0x2e6d3f;
  if(pet === "dragon") return 0x4a2430;
  return bgTheme(bg).fog;
}

/* ---------- mounts ---------- */
var MODE_CFG = {
  hero:   { yaw:0.3,  cam:[0, 0.35, 4.6],   scale:0.72, bubbles:26, shadow:512, ocean:true },
  home:   { yaw:0.26, cam:[0.2, 0.55, 6.2], scale:0.96, bubbles:36, shadow:1024, ocean:true },
  battle: { yaw:1.02, cam:[0.3, 0.55, 5.65], scale:1.0, bubbles:14, shadow:512 },
  scbattle:{ yaw:1.02, cam:[0.3, 0.55, 5.65], scale:1.0, bubbles:14, shadow:512 },
  result: { yaw:0.3,  cam:[0.45, 0.5, 5.4],  scale:0.98, bubbles:18, shadow:512 }
};
/* stage scale lives in PET_CFG (wide gaps per pet) */
var ACTION_DUR = { tap:0.9, feed:1.05, approach:0.62, attack:0.68, hurt:0.88,
                   victory:0.95, heal:0.95, evolve:1.7 };

function buildMountModel(m){
  if(m.refs){
    m.scene.remove(m.refs.root);
    disposeGroup(m.refs.root);
  }
  var refs = buildPet(m.pet, m.stage);
  m.refs = refs;
  var acc = buildAccessory(m.acc, m.pet, m.stage);
  if(acc.head && refs.head) refs.head.add(acc.head);
  else if(acc.head) refs.body.add(acc.head);
  if(acc.body) refs.body.add(acc.body);
  refs.root.scale.setScalar(MODE_CFG[m.mode].scale * stageScale(m.pet, m.stage) * (m.scaleMul || 1));
  m.scene.add(refs.root);
}

function createMount(mode, el, opts){
  var cfg = MODE_CFG[mode];
  var renderer;
  try{
    renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, powerPreference:"low-power" });
  }catch(e){
    failed = true;
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  var canvas = renderer.domElement;
  canvas.className = "turtle3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  if(mode === "home") canvas.style.touchAction = "pan-y";

  var scene = new THREE.Scene();
  var pet = PET_CFG[opts.pet] ? opts.pet : "turtle";
  var pcfg = petCfg(pet);
  var bg = isBgId(opts.background) ? opts.background : "ocean";
  if(cfg.ocean) scene.fog = new THREE.Fog(habitatFog(pet, bg), 8.5, 17);
  var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
  camera.position.set(cfg.cam[0], cfg.cam[1], cfg.cam[2]);
  camera.lookAt(0, 0.02, 0);

  var hemi = new THREE.HemisphereLight(pcfg.light.hemiSky, pcfg.light.hemiGround, 1.38);
  scene.add(hemi);
  var key = new THREE.DirectionalLight(pcfg.light.key, 2.55);
  key.position.set(3, 5, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(cfg.shadow, cfg.shadow);
  key.shadow.camera.left = cfg.ocean ? -4.4 : -2.4;
  key.shadow.camera.right = cfg.ocean ? 4.4 : 2.4;
  key.shadow.camera.top = 2.6; key.shadow.camera.bottom = -2;
  key.shadow.camera.near = 1; key.shadow.camera.far = 14;
  key.shadow.bias = -0.002;
  scene.add(key);
  var rim = new THREE.DirectionalLight(pcfg.light.rim, 0.95);
  rim.position.set(-4, 2.2, -3.5);
  scene.add(rim);
  var fill = new THREE.DirectionalLight(0xffffff, 0.55);
  fill.position.set(-2, 1, 5);
  scene.add(fill);

  /* element habitat behind the pet (hero + home only) */
  var habitat = null;
  if(cfg.ocean){
    habitat = buildHabitat(mode, pet, bg);
    scene.add(habitat.far); scene.add(habitat.mid); scene.add(habitat.near);
  }

  /* ground: real shadow catcher + soft contact ellipse */
  var shadowCatcher = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 36),
    new THREE.ShadowMaterial({ opacity:0.26 }));
  shadowCatcher.rotation.x = -Math.PI/2;
  shadowCatcher.position.y = -1.03;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);
  var contact = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 1.6),
    new THREE.MeshBasicMaterial({ map:shadowTexture(), transparent:true, opacity:0.5, depthWrite:false }));
  contact.rotation.x = -Math.PI/2;
  contact.position.y = cfg.ocean ? (mode === "hero" ? -1.16 : -1.08) : -1.02;
  scene.add(contact);

  /* ambient element particles: bubbles / pollen-fireflies / embers */
  var bubbles = makePoints(cfg.bubbles, pcfg.ambient.size, pcfg.ambient.color,
    (mode === "battle" || mode === "scbattle") ? pcfg.ambient.opacity*0.65 : pcfg.ambient.opacity, pcfg.ambient.additive);
  var bubbleSeed = [];
  for(var i = 0; i < cfg.bubbles; i++){
    var bubbleSpread = mode === "hero" ? 5.6 : (mode === "home" ? 2.8 : 1.7);
    bubbleSeed.push({
      x:(Math.random()*2 - 1)*bubbleSpread, y:-1 + Math.random()*2.7, z:(Math.random()*2 - 1)*1.4 - 0.5,
      sp:0.14 + Math.random()*0.22, ph:Math.random()*Math.PI*2
    });
  }
  scene.add(bubbles.points);

  /* element spray (attack) + heal sparkles */
  var spray = makePoints(110, 0.17, pcfg.spray.color, 0.9, true);
  spray.points.visible = false;
  scene.add(spray.points);
  var sparkles = makePoints(42, 0.15, pcfg.sparkle, 0.95, true);
  sparkles.points.visible = false;
  scene.add(sparkles.points);

  /* bubble puffs the turtle blows while pausing / being tapped */
  var puffs = makePoints(18, 0.11, pcfg.puff.color, 0.85, pet !== "turtle");
  puffs.points.visible = false;
  scene.add(puffs.points);
  var puffData = [];
  for(var pi2 = 0; pi2 < puffs.n; pi2++)
    puffData.push({ age:9, life:1, x:0, y:-10, z:0, vx:0, vy:0, ph:Math.random()*6.28 });

  /* shield bubble */
  var shield = new THREE.Group();
  var shieldOuter = new THREE.Mesh(new THREE.SphereGeometry(1.46, 36, 26),
    new THREE.MeshPhongMaterial({ color:pcfg.shield[0], transparent:true, opacity:0.15,
      shininess:140, specular:0xffffff, depthWrite:false }));
  var shieldInner = new THREE.Mesh(new THREE.SphereGeometry(1.42, 36, 26),
    new THREE.MeshBasicMaterial({ color:pcfg.shield[1], transparent:true, opacity:0.1,
      side:THREE.BackSide, blending:THREE.AdditiveBlending, depthWrite:false }));
  shieldOuter.castShadow = shieldInner.castShadow = false;
  shield.add(shieldOuter); shield.add(shieldInner);
  shield.position.y = 0.02;
  shield.scale.setScalar(0.001);
  shield.visible = false;
  scene.add(shield);

  /* evolution ring + glow light */
  var evoRing = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.035, 12, 56),
    new THREE.MeshBasicMaterial({ color:pcfg.evo, transparent:true, opacity:0,
      blending:THREE.AdditiveBlending, depthWrite:false }));
  evoRing.rotation.x = Math.PI/2;
  evoRing.position.y = -0.85;
  evoRing.castShadow = false;
  scene.add(evoRing);
  var evoLight = new THREE.PointLight(pcfg.evo, 0, 7, 2);
  evoLight.position.set(0, 0.6, 1.2);
  scene.add(evoLight);

  var m = {
    mode:mode, el:el, canvas:canvas, renderer:renderer, scene:scene, camera:camera,
    pet:pet, stage:clamp(opts.stage || 1, 1, 5), acc:opts.acc || "",
    lights:{ hemi:hemi, key:key, rim:rim },
    refs:null, visible:false, w:0, h:0,
    action:null, shieldOn:false, shieldAmt:0, boss:false, bossAmt:0,
    dragYaw:0, dragPitch:0, dragging:false, dragMoved:0, suppressClick:false,
    blinkNext:1.5 + Math.random()*2.5, blinkT:-1,
    bubbles:bubbles, bubbleSeed:bubbleSeed, spray:spray, sprayData:null,
    sparkles:sparkles, shield:shield, evoRing:evoRing, evoLight:evoLight,
    contact:contact, time:Math.random()*10,
    habitat:habitat, bg:bg, puffs:puffs, puffData:puffData, scaleMul:1,
    zoneEl:opts.zoneEl || null,
    onTapTurtle:opts.onTapTurtle || null, onTapPoint:opts.onTapPoint || null,
    strokePhase:Math.random()*6.28, dragEndAt:-99, boundsInit:false,
    bounds:{ minX:-1, maxX:1, minY:-0.2, maxY:0.4, centerX:0, visibleW:5, visibleH:4, eggY:0 },
    roam:cfg.ocean ? { x:0, y:0, z:0, yaw:cfg.yaw, state:"pause", t:0, dur:rand(1, 2),
      fromX:0, fromY:0, fromZ:0, toX:0, toY:0, toZ:0, swimDur:1, dist:0,
      lookYaw:0, lookT:0, headYaw:0, puffT:rand(1.5, 3),
      bank:0, pitch:0, eggRoll:0, swimAmt:0 } : null
  };
  buildMountModel(m);
  el.appendChild(canvas);
  el.classList.add("has-3d");

  canvas.addEventListener("webglcontextlost", function(ev){
    ev.preventDefault();
    failed = true;
    Object.keys(mounts).forEach(function(k){
      var mm = mounts[k];
      if(mm.el) mm.el.classList.remove("has-3d");
      if(mm.canvas.parentNode) mm.canvas.parentNode.removeChild(mm.canvas);
    });
    var pf = document.getElementById("playerFighter");
    if(pf) pf.classList.remove("has-3d");
    var spf = document.getElementById("scPlayerFighter");
    if(spf) spf.classList.remove("has-3d");
    mounts = {};
  });

  if(window.IntersectionObserver){
    m.io = new IntersectionObserver(function(entries){
      m.visible = entries[0].isIntersecting;
      if(m.visible){ resizeMount(m); renderMount(m, 0); ensureLoop(); }
    }, { threshold:0.04 });
    m.io.observe(canvas);
  } else {
    m.visible = true;
  }

  if(mode === "home") attachDrag(m);
  if(mode === "battle" || mode === "scbattle") attachBattleObserver(m);
  resizeMount(m);
  renderMount(m, 0);
  return m;
}

function rebuildHabitat(m){
  if(!MODE_CFG[m.mode].ocean) return;
  if(m.habitat){
    [m.habitat.far, m.habitat.mid, m.habitat.near].forEach(function(layer){
      m.scene.remove(layer);
      disposeGroup(layer);
    });
  }
  m.habitat = buildHabitat(m.mode, m.pet, m.bg);
  m.scene.add(m.habitat.far); m.scene.add(m.habitat.mid); m.scene.add(m.habitat.near);
  if(m.scene.fog) m.scene.fog.color.setHex(habitatFog(m.pet, m.bg));
  if(m.roam) computeBounds(m);
  renderMount(m, 0);
  ensureLoop();
}
/* Retint lights + particles when the player switches pet. */
function applyPetColors(m){
  var pcfg = petCfg(m.pet);
  m.lights.hemi.color.setHex(pcfg.light.hemiSky);
  m.lights.hemi.groundColor.setHex(pcfg.light.hemiGround);
  m.lights.key.color.setHex(pcfg.light.key);
  m.lights.rim.color.setHex(pcfg.light.rim);
  var amb = m.bubbles.points.material;
  amb.color.setHex(pcfg.ambient.color);
  amb.size = pcfg.ambient.size;
  amb.opacity = (m.mode === "battle" || m.mode === "scbattle") ? pcfg.ambient.opacity*0.65 : pcfg.ambient.opacity;
  amb.blending = pcfg.ambient.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
  amb.needsUpdate = true;
  m.spray.points.material.color.setHex(pcfg.spray.color);
  m.sparkles.points.material.color.setHex(pcfg.sparkle);
  var puffMat = m.puffs.points.material;
  puffMat.color.setHex(pcfg.puff.color);
  puffMat.blending = m.pet !== "turtle" ? THREE.AdditiveBlending : THREE.NormalBlending;
  puffMat.needsUpdate = true;
  m.shield.children[0].material.color.setHex(pcfg.shield[0]);
  m.shield.children[1].material.color.setHex(pcfg.shield[1]);
  m.evoRing.material.color.setHex(pcfg.evo);
  m.evoLight.color.setHex(pcfg.evo);
}
function resizeMount(m){
  var w = m.el.clientWidth, h = m.el.clientHeight;
  if(!w || !h) return;
  if(w === m.w && h === m.h) return;
  m.w = w; m.h = h;
  var dprCap = motion === "simple" ? 1.5 : (m.mode === "home" ? 2 : 1.75);
  m.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
  m.renderer.setSize(w, h, false);
  m.camera.aspect = w / h;
  m.camera.updateProjectionMatrix();
  if(m.roam) computeBounds(m);
}


/* ---------- free roaming (hero + home) ----------
   Bounds keep the turtle inside its own area: the whole pet-home
   scene, or the hero card's stage zone (measured from the DOM so
   it never swims under the card text). The egg hops and rolls
   along the sand instead of swimming. */
function computeBounds(m){
  var cfg = MODE_CFG[m.mode], b = m.bounds;
  var visH = 2 * cfg.cam[2] * Math.tan(m.camera.fov * Math.PI / 360);
  var visW = visH * m.camera.aspect;
  b.visibleW = visW; b.visibleH = visH;
  if(m.mode === "hero"){
    /* Full-width stage: the turtle roams the whole card above the
       semi-transparent info strip pinned to the bottom, so it is
       never covered by the panel on phone or desktop. */
    m.scaleMul = clamp(Math.pow(m.camera.aspect / 1.65, 0.16), 0.95, 1.3) * 0.85;
    b.centerX = 0;
    var scaleTotal = cfg.scale * stageScale(m.pet, m.stage) * m.scaleMul;
    var amp = clamp(visW/2 - 1.18 * scaleTotal, 0.35, 3.6);
    m.viewShiftFrac = 0;
    m.viewShiftWorld = 0;
    if(m.camera.clearViewOffset) m.camera.clearViewOffset();
    if(motion === "simple") amp *= 0.85;
    b.minX = -amp; b.maxX = amp;
    b.eggY = 0.62;
    if(isGround(m.pet, m.stage)){ b.minY = b.maxY = b.eggY; }
    else if(m.pet === "turtle"){ b.minY = 0.38; b.maxY = 0.95; }
    else { b.minY = 0.48; b.maxY = 1.02; }
  } else {
    m.scaleMul = 1;
    b.centerX = 0;
    var homeAmp = clamp(visW/2 - 1.24, 0.4, 2.5);
    if(motion === "simple") homeAmp *= 0.82;
    b.minX = -homeAmp; b.maxX = homeAmp;
    b.eggY = 0;
    if(isGround(m.pet, m.stage)){ b.minY = b.maxY = b.eggY; }
    else if(m.pet === "turtle"){ b.minY = -0.2; b.maxY = 0.4; }
    else { b.minY = -0.02; b.maxY = 0.52; }
  }
  if(m.refs) m.refs.root.scale.setScalar(
    cfg.scale * stageScale(m.pet, m.stage) * m.scaleMul);
  var r = m.roam;
  if(r){
    if(!m.boundsInit){
      m.boundsInit = true;
      r.x = r.fromX = r.toX = b.centerX;
      r.y = r.fromY = r.toY = isGround(m.pet, m.stage) ? b.eggY : 0.25;
    }
    r.x = clamp(r.x, b.minX, b.maxX);
    r.y = clamp(r.y, b.minY, b.maxY);
    r.toX = clamp(r.toX, b.minX, b.maxX);
    r.toY = clamp(r.toY, b.minY, b.maxY);
  }
  if(m.habitat) m.habitat.fish.forEach(function(f){ f.range = visW/2 + 1.4; });
}
function setRoamTarget(m, x, y, z, fast){
  var r = m.roam, b = m.bounds;
  if(!r) return false;
  x = clamp(x, b.minX, b.maxX);
  y = isGround(m.pet, m.stage) ? b.eggY : clamp(y, b.minY, b.maxY);
  var dx = x - r.x, dy = y - r.y;
  var dist = Math.hypot(dx, dy);
  if(dist < 0.1){
    r.state = "pause"; r.t = 0; r.dur = rand(1.4, 2.6);
    return true;
  }
  r.fromX = r.x; r.fromY = r.y; r.fromZ = r.z;
  r.toX = x; r.toY = y; r.toZ = z == null ? r.z : clamp(z, -0.3, 0.2);
  r.dist = dist;
  var speed = m.mode === "hero" ? 0.55 + (b.maxX - b.minX) * 0.09 : 0.62;
  if(m.stage === 1) speed = 0.42;
  else if(isGround(m.pet, m.stage)) speed *= 0.78;
  if(motion === "simple") speed *= 0.65;
  if(fast) speed *= 1.9;
  r.swimDur = clamp(dist / speed, 0.45, 2.8);
  r.state = "swim"; r.t = 0;
  return true;
}
function pickRoamTarget(m){
  var r = m.roam, b = m.bounds;
  var best = null, bestScore = -1;
  for(var i = 0; i < 7; i++){
    var x = rand(b.minX, b.maxX);
    var y = isGround(m.pet, m.stage) ? b.eggY : rand(b.minY, b.maxY);
    var d = Math.hypot(x - r.x, y - r.y);
    var score = d + Math.random() * 0.35;
    if(score > bestScore){ bestScore = score; best = { x:x, y:y, d:d }; }
  }
  var minDist = m.mode === "hero" ? Math.max(0.5, (b.maxX - b.minX) * 0.28) : 0.75;
  if(!best || best.d < minDist){
    /* head for the far side instead of dithering in place */
    best = { x:(r.x < b.centerX ? b.maxX : b.minX) * rand(0.75, 1) +
               (r.x < b.centerX ? 0 : b.centerX * 2 * rand(0, 0.25)),
             y:isGround(m.pet, m.stage) ? b.eggY : rand(b.minY, b.maxY) };
    if(m.mode === "hero") best.x = r.x < b.centerX ? b.maxX : b.minX;
  }
  setRoamTarget(m, best.x, best.y,
    m.mode === "hero" ? rand(-0.15, 0.1) : rand(-0.28, 0.18), false);
}
function emitPuff(m, n){
  if(!m.roam || motion === "reduced") return;
  var r = m.roam;
  var sc = MODE_CFG[m.mode].scale * stageScale(m.pet, m.stage) * m.scaleMul;
  var mouth = m.refs ? m.refs.mouth : { y:0.5, z:0.95 };
  var ox = r.x + Math.sin(r.yaw) * mouth.z * sc;
  var oy = r.y + mouth.y * sc + 0.1;
  var oz = r.z + Math.cos(r.yaw) * mouth.z * sc;
  var puffCfg = petCfg(m.pet).puff;
  var emitted = 0;
  for(var i = 0; i < m.puffData.length && emitted < n; i++){
    var p = m.puffData[i];
    if(p.age < p.life) continue;
    p.age = 0; p.life = rand(1.0, 1.6);
    p.x = ox + rand(-0.06, 0.06); p.y = oy + rand(-0.04, 0.06); p.z = oz;
    p.vx = Math.sin(r.yaw) * rand(0.08, 0.2) * puffCfg.drift;
    p.vy = rand(0.34, 0.52) * puffCfg.vy;
    emitted++;
  }
  if(emitted) m.puffs.points.visible = true;
}
function updateRoam(m, dt){
  var r = m.roam;
  if(!r) return;
  var cfg = MODE_CFG[m.mode];
  var swimming = r.state === "swim" && !m.action && !m.dragging;
  r.swimAmt += ((swimming ? 1 : 0) - r.swimAmt) * Math.min(1, dt * 3.2);
  if(motion === "reduced" || dt <= 0) return;
  /* drag angle eases home after a few seconds so roaming reads clean */
  if(!m.dragging && m.time - m.dragEndAt > 5){
    m.dragYaw = lerp(m.dragYaw, 0, Math.min(1, dt * 0.9));
    m.dragPitch = lerp(m.dragPitch, 0, Math.min(1, dt * 0.9));
  }
  if(m.action || m.dragging){
    r.bank = lerp(r.bank, 0, Math.min(1, dt * 4));
    r.pitch = lerp(r.pitch, 0, Math.min(1, dt * 4));
    r.eggRoll = lerp(r.eggRoll, 0, Math.min(1, dt * 4));
    return;
  }
  r.t += dt;
  var bankTarget = 0, pitchTarget = 0;
  if(r.state === "pause"){
    r.lookT -= dt;
    if(r.lookT <= 0){ r.lookYaw = rand(-0.55, 0.55); r.lookT = rand(0.8, 1.9); }
    r.yaw = angleLerp(r.yaw, cfg.yaw + r.lookYaw * 0.55, dt * 1.7);
    r.headYaw = lerp(r.headYaw, r.lookYaw * 0.75, Math.min(1, dt * 3));
    r.puffT -= dt;
    if(r.puffT <= 0){ emitPuff(m, 5); r.puffT = rand(2.4, 4.6); }
    if(r.t >= r.dur) pickRoamTarget(m);
  } else {
    var p = clamp(r.t / r.swimDur, 0, 1);
    var e = easeInOut(p);
    var dx = r.toX - r.fromX, dy = r.toY - r.fromY;
    r.x = lerp(r.fromX, r.toX, e);
    r.z = lerp(r.fromZ, r.toZ, e);
    if(m.stage === 1){
      /* egg / seed: hop and roll along the ground */
      var hops = Math.max(2, Math.round(r.dist * 2.2));
      var hopPhase = p * hops * Math.PI;
      r.y = m.bounds.eggY + Math.abs(Math.sin(hopPhase)) * 0.17;
      r.eggRoll = Math.sin(hopPhase) * 0.16 * (dx >= 0 ? 1 : -1);
      r.yaw = angleLerp(r.yaw, cfg.yaw * 0.4 + clamp(dx * 0.4, -0.55, 0.55), dt * 2.4);
    } else if(isGround(m.pet, m.stage)){
      /* walkers (seedling / guardian / baby / giant dragon): stride
         along the floor, body turned toward the walk */
      r.y = m.bounds.eggY + Math.abs(Math.sin(p * r.dist * 5.2)) * 0.045;
      var desiredW = Math.abs(dx) < 0.15 ? cfg.yaw : Math.atan2(dx, 0.62);
      var yawErrW = desiredW - r.yaw;
      r.yaw = angleLerp(r.yaw, desiredW, dt * 2.7);
      bankTarget = clamp(-yawErrW * 0.2, -0.16, 0.16);
      r.headYaw = lerp(r.headYaw, clamp(yawErrW * 0.45, -0.4, 0.4), Math.min(1, dt * 3));
    } else {
      r.y = lerp(r.fromY, r.toY, e) + Math.sin(p * Math.PI) * 0.07;
      var desired = Math.abs(dx) < 0.15 ? cfg.yaw : Math.atan2(dx, 0.62);
      var yawErr = desired - r.yaw;
      r.yaw = angleLerp(r.yaw, desired, dt * 2.7);
      bankTarget = clamp(-yawErr * 0.34, -0.27, 0.27);
      pitchTarget = clamp(-dy / Math.max(r.dist, 0.001) * 0.32, -0.3, 0.3);
      r.headYaw = lerp(r.headYaw, clamp(yawErr * 0.45, -0.4, 0.4), Math.min(1, dt * 3));
    }
    if(p >= 1){
      r.x = r.toX; r.z = r.toZ;
      r.y = isGround(m.pet, m.stage) ? m.bounds.eggY : r.toY;
      r.state = "pause"; r.t = 0;
      r.dur = m.mode === "hero" ? rand(1.2, 2.6) : rand(1.6, 3.6);
      r.lookYaw = rand(-0.5, 0.5); r.lookT = rand(0.6, 1.4);
      if(Math.random() < 0.55) emitPuff(m, 4);
    }
  }
  r.bank = lerp(r.bank, bankTarget, Math.min(1, dt * 4));
  r.pitch = lerp(r.pitch, pitchTarget, Math.min(1, dt * 4));
  if(m.stage !== 1 || r.state !== "swim")
    r.eggRoll = lerp(r.eggRoll, 0, Math.min(1, dt * 4));
}
function updateHabitat(m, dt){
  var oc = m.habitat;
  if(!oc) return;
  var t = m.time, simple = motion === "simple";
  var amp = simple ? 0.55 : 1;
  oc.rays.forEach(function(ray){
    ray.mesh.material.opacity = ray.baseO * (0.72 + 0.28 * Math.sin(t * 0.7 + ray.phase));
    ray.mesh.position.x = ray.baseX + Math.sin(t * 0.24 + ray.phase) * 0.2;
  });
  oc.weed.forEach(function(w){
    w.pivot.rotation.z = w.base + Math.sin(t * 1.1 + w.phase) * 0.13 * amp;
    w.pivot.rotation.x = Math.sin(t * 0.9 + w.phase) * 0.05 * amp;
  });
  oc.fish.forEach(function(f, i){
    f.g.visible = !simple || i % 2 === 0;
    if(dt > 0 && motion !== "reduced"){
      f.g.position.x += f.dir * f.speed * dt * (simple ? 0.6 : 1);
      if(f.g.position.x > f.range) f.g.position.x = -f.range;
      if(f.g.position.x < -f.range) f.g.position.x = f.range;
    }
    f.g.position.y = f.baseY + Math.sin(t * 1.6 + f.phase) * 0.09 * amp;
    f.g.rotation.y = f.dir > 0 ? 0 : Math.PI;
    f.g.rotation.z = Math.sin(t * 2.1 + f.phase) * 0.06 * amp;
    f.tail.rotation.y = Math.sin(t * 9 + f.phase) * 0.55 * amp;
  });
  if(m.pet === "turtle") sandTexture().offset.x = Math.sin(t * 0.16) * 0.018;
  /* fireflies wander, embers rise; lava + glow breathe */
  if(oc.points){
    var pp = oc.points.pts.pos, kind = oc.points.kind;
    for(var qi = 0; qi < oc.points.pts.n; qi++){
      var qs = oc.points.seed[qi];
      if(kind === "ember" && dt > 0 && motion !== "reduced"){
        qs.y += dt * qs.sp * (simple ? 0.6 : 1);
        if(qs.y > 2.0) qs.y = -1.05;
      }
      pp[qi*3] = qs.x + Math.sin(t * qs.sp + qs.ph) * (kind === "firefly" ? 0.34 : 0.13);
      pp[qi*3 + 1] = qs.y + (kind === "firefly" ? Math.sin(t * qs.sp * 1.4 + qs.ph * 2) * 0.17 : 0);
      pp[qi*3 + 2] = qs.z + Math.cos(t * qs.sp * 0.8 + qs.ph) * 0.12;
    }
    oc.points.pts.points.geometry.attributes.position.needsUpdate = true;
    oc.points.pts.points.material.opacity =
      kind === "firefly" ? 0.65 + 0.35*Math.sin(t*2.3) : 0.9;
  }
  if(oc.glow) oc.glow.intensity = 4.6 + Math.sin(t*7.3)*0.9 + Math.sin(t*13.7)*0.5;
  if(oc.lavaMats) oc.lavaMats.forEach(function(lm, li){
    lm.emissiveIntensity = 1.45 + Math.sin(t*2.6 + li*1.9)*0.35;
  });
  /* parallax: layers drift against the turtle, drag turns the reef */
  var relX = m.roam ? m.roam.x - m.bounds.centerX : 0;
  var shift = m.viewShiftWorld || 0;
  oc.far.position.x = shift * 0.5 - relX * 0.05;
  oc.mid.position.x = shift * 0.72 - relX * 0.11;
  oc.near.position.x = shift * 0.85 - relX * 0.2;
  oc.far.rotation.y = m.dragYaw * 0.3;
  oc.mid.rotation.y = m.dragYaw * 0.48;
  oc.near.rotation.y = m.dragYaw * 0.62;
}

/* ---------- pet home: drag to rotate, tap to swim / play ---------- */
function attachDrag(m){
  var startX = 0, startY = 0, baseYaw = 0, basePitch = 0, pointerId = null;
  m.canvas.addEventListener("pointerdown", function(ev){
    pointerId = ev.pointerId;
    startX = ev.clientX; startY = ev.clientY;
    baseYaw = m.dragYaw; basePitch = m.dragPitch;
    m.dragging = true; m.dragMoved = 0;
    try{ m.canvas.setPointerCapture(pointerId); }catch(e){}
  });
  m.canvas.addEventListener("pointermove", function(ev){
    if(!m.dragging || ev.pointerId !== pointerId) return;
    var dx = ev.clientX - startX, dy = ev.clientY - startY;
    m.dragMoved = Math.max(m.dragMoved, Math.abs(dx) + Math.abs(dy));
    if(Math.abs(dx) > 4){
      m.dragYaw = clamp(baseYaw + dx*0.011, -1.0, 1.0);
      m.dragPitch = clamp(basePitch + dy*0.004, -0.22, 0.3);
      if(motion === "reduced") renderMount(m, 0);
    }
  });
  function end(ev){
    if(ev.pointerId !== pointerId) return;
    var wasTap = m.dragMoved <= 9;
    m.dragging = false;
    m.dragEndAt = m.time;
    pointerId = null;
    if(m.dragMoved > 9){ m.suppressClick = true; return; }
    if(wasTap && ev.type === "pointerup") homeTap(m, ev);
  }
  m.canvas.addEventListener("pointerup", end);
  m.canvas.addEventListener("pointercancel", end);
}
/* Tap the turtle = play (jump/spin/hearts via the page callback);
   tap anywhere else in the water = swim over there. */
function homeTap(m, ev){
  if(!m.roam) return;
  var rect = m.canvas.getBoundingClientRect();
  if(!rect.width || !rect.height) return;
  var fx = (ev.clientX - rect.left) / rect.width;
  var fy = (ev.clientY - rect.top) / rect.height;
  var wx = (fx - 0.5) * m.bounds.visibleW;
  var wy = (0.5 - fy) * m.bounds.visibleH + 0.05;
  var sc = MODE_CFG[m.mode].scale * stageScale(m.pet, m.stage) * m.scaleMul;
  var ex = (wx - m.roam.x) / (0.98 * sc), ey = (wy - m.roam.y) / (0.88 * sc);
  if(ex*ex + ey*ey < 1){
    emitPuff(m, 4);
    if(m.onTapTurtle) m.onTapTurtle();
    return;
  }
  if(motion === "reduced") return;
  if(m.onTapPoint) m.onTapPoint(fx, fy);
  setRoamTarget(m, wx, wy, rand(-0.15, 0.12), false);
  ensureLoop();
}

/* ---------- battle: react to the existing battle CSS classes ---------- */
function attachBattleObserver(m){
  var sc = m.mode === "scbattle";
  var pf = document.getElementById(sc ? "scPlayerFighter" : "playerFighter");
  var arena = document.getElementById(sc ? "scBattleArena" : "battleArena");
  if(pf){
    pf.classList.add("has-3d");
    m.shieldOn = pf.classList.contains("shield-on");
    var prev = pf.className;
    new MutationObserver(function(){
      var now = pf.className;
      function added(cls){ return now.indexOf(cls) >= 0 && prev.indexOf(cls) < 0; }
      if(added("cast")) startAction(m, "attack");
      else if(added("hurt")) startAction(m, "hurt");
      else if(added("victory")) startAction(m, "victory");
      else if(added("heal-rise")) startAction(m, "heal");
      m.shieldOn = now.indexOf("shield-on") >= 0;
      prev = now;
      ensureLoop();
    }).observe(pf, { attributes:true, attributeFilter:["class"] });
  }
  if(arena){
    m.boss = arena.classList.contains("boss-mode");
    new MutationObserver(function(){
      m.boss = arena.classList.contains("boss-mode");
      ensureLoop();
    }).observe(arena, { attributes:true, attributeFilter:["class"] });
  }
}

/* ---------- actions ---------- */
function startAction(m, name){
  if(!m || failed) return;
  if(motion === "reduced"){ renderMount(m, 0); return; }
  m.action = { name:name, t:0, dur:ACTION_DUR[name] || 0.8, sprayed:false };
  ensureLoop();
}
function facingDir(m){
  var yaw = MODE_CFG[m.mode].yaw + m.dragYaw;
  return { x:Math.sin(yaw), z:Math.cos(yaw) };
}
function burstSpray(m){
  var dir = (m.mode === "battle" || m.mode === "scbattle") ? { x:1, z:0.18 } : facingDir(m);
  var len = Math.hypot(dir.x, dir.z); dir.x /= len; dir.z /= len;
  var bx = m.roam ? m.roam.x : 0, by = m.roam ? m.roam.y : 0, bz = m.roam ? m.roam.z : 0;
  var mouth = m.refs ? m.refs.mouth : { y:0.72, z:1.15 };
  var sc = MODE_CFG[m.mode].scale * stageScale(m.pet, m.stage) * m.scaleMul;
  var origin = { x:bx + dir.x*mouth.z*sc, y:by + mouth.y*sc, z:bz + dir.z*mouth.z*sc };
  var sprayCfg = petCfg(m.pet).spray;
  var data = [];
  for(var i = 0; i < m.spray.n; i++){
    var spread = 0.34;
    var vx = dir.x*(2.7 + Math.random()*2.1)*sprayCfg.speed + (Math.random()*2 - 1)*spread;
    var vz = dir.z*(2.7 + Math.random()*2.1)*sprayCfg.speed + (Math.random()*2 - 1)*spread;
    var vy = (0.7 + Math.random()*1.15) * sprayCfg.vy;
    data.push({ x:origin.x, y:origin.y, z:origin.z, vx:vx, vy:vy, vz:vz,
                life:0.45 + Math.random()*0.32, age:0 });
  }
  m.sprayData = data;
  m.spray.points.visible = true;
}

/* ---------- per-frame pose ---------- */
function poseMount(m, dt){
  var cfg = MODE_CFG[m.mode];
  var refs = m.refs, body = refs.body, root = refs.root;
  var simple = motion === "simple";
  var amp = simple ? 0.45 : 1;
  var speed = simple ? 0.6 : 1;
  var t = m.time;

  /* action progress */
  var act = m.action, ap = 0;
  if(act){
    act.t += dt;
    ap = clamp(act.t / act.dur, 0, 1);
    if(ap >= 1){ m.action = null; act = null; }
  }
  var name = act ? act.name : "";

  updateRoam(m, dt);
  updateHabitat(m, dt);
  var roam = m.roam;
  var heading = roam ? roam.yaw + m.dragYaw * 0.38 : cfg.yaw + m.dragYaw;
  var dir = (m.mode === "battle" || m.mode === "scbattle") ? { x:1, z:0 }
    : { x:Math.sin(heading), z:Math.cos(heading) };
  var lunge = 0, jump = 0, spin = 0, squash = 1, retract = 0, tilt = 0, bite = 0;

  if(name === "attack"){
    if(ap < 0.26) lunge = -0.16 * easeOut(ap/0.26);
    else if(ap < 0.52) lunge = lerp(-0.16, m.stage === 1 ? 0.62 : 0.5, easeOut((ap - 0.26)/0.26));
    else lunge = lerp(m.stage === 1 ? 0.62 : 0.5, 0, easeInOut((ap - 0.52)/0.48));
    tilt = -0.14 * Math.sin(ap*Math.PI);
    if(!act.sprayed && ap >= 0.3){ act.sprayed = true; if(m.stage > 1) burstSpray(m); }
    if(m.stage === 1) spin = 0.5 * Math.sin(ap*Math.PI*2);
  } else if(name === "hurt"){
    lunge = -0.34 * Math.sin(Math.min(1, ap*1.15)*Math.PI);
    retract = Math.sin(Math.min(1, ap*1.2)*Math.PI);
    tilt = 0.16 * Math.sin(ap*Math.PI*2) * (1 - ap);
    squash = 1 - 0.08*Math.sin(ap*Math.PI);
  } else if(name === "tap" || name === "victory"){
    spin = Math.PI*2 * easeInOut(ap);
    jump = (name === "tap" ? 0.42 : 0.34) * Math.sin(ap*Math.PI);
    squash = 1 + 0.07*Math.sin(ap*Math.PI*2);
  } else if(name === "feed"){
    lunge = 0.3 * Math.sin(Math.min(1, ap*1.1)*Math.PI);
    bite = Math.max(0, Math.sin(ap*Math.PI*5)) * (1 - ap*0.5);
    jump = 0.08 * Math.sin(ap*Math.PI*3);
  } else if(name === "approach"){
    lunge = 0.26 * Math.sin(ap*Math.PI);
    tilt = -0.1 * Math.sin(ap*Math.PI);
  } else if(name === "heal"){
    jump = 0.3 * Math.sin(ap*Math.PI);
    spin = Math.PI*2 * easeInOut(ap) * 0.5;
  } else if(name === "evolve"){
    spin = Math.PI*4 * easeInOut(ap);
    jump = 0.34 * Math.sin(ap*Math.PI);
    squash = ap < 0.45 ? lerp(1, 0.8, easeInOut(ap/0.45))
                        : lerp(0.8, 1, easeBack((ap - 0.45)/0.55));
  }

  /* idle bob: flyers hover higher and bob deeper, walkers stay put */
  var bob = Math.sin(t*1.7*speed) * (refs.bobAmp || 0.055) * amp;
  var roll = Math.sin(t*1.25*speed) * 0.045 * amp;
  var pitch = Math.sin(t*1.45*speed + 1.1) * 0.035 * amp;
  var swayYaw = m.dragging ? 0 : Math.sin(t*0.45*speed) * 0.15 * amp;

  root.position.set((roam ? roam.x : 0) + dir.x*lunge,
    (roam ? roam.y : (refs.hoverY || 0)) + bob * (roam ? 0.65 : 1) + jump,
    (roam ? roam.z : 0) + dir.z*lunge);
  root.rotation.y = (roam ? roam.yaw : cfg.yaw) + m.dragYaw * (roam ? 0.38 : 1) +
    swayYaw * (roam && roam.state === "swim" ? 0.25 : 1) + spin;
  body.rotation.z = roll + tilt + (roam ? roam.bank + roam.eggRoll : 0);
  body.rotation.x = pitch + m.dragPitch + (name === "attack" ? tilt*0.6 : 0) +
    (roam ? roam.pitch : 0);
  body.scale.set(2 - squash > 1.12 ? 1.12 : 2 - squash, squash, 2 - squash > 1.12 ? 1.12 : 2 - squash);
  if(refs.egg && (!roam || roam.state === "pause")){
    body.rotation.z += Math.sin(t*2.1*speed) * 0.05 * amp;
    root.position.y += Math.abs(Math.sin(t*2.1*speed)) * 0.03 * amp;
  }

  /* head bob / retract / bite */
  if(refs.head && refs.headBase){
    var rScale = refs.retractScale == null ? 1 : refs.retractScale;
    var idleRetract = (0.5 + 0.5*Math.sin(t*0.55*speed)) * 0.07 * amp * rScale;
    refs.head.position.z = refs.headBase.z - idleRetract - retract*0.36*rScale + bite*0.1;
    refs.head.position.y = refs.headBase.y + Math.sin(t*1.9*speed + 0.6) * 0.035 * amp - retract*0.16*rScale;
    refs.head.rotation.x = Math.sin(t*1.6*speed) * 0.06 * amp + retract*0.35 + bite*0.34;
    refs.head.rotation.y = Math.sin(t*0.7*speed) * 0.14 * amp * (roam ? 0.45 : 1) +
      (roam ? roam.headYaw : 0);
  }
  /* flipper strokes (faster and stronger while roaming) */
  m.strokePhase += dt * 2.7 * speed * (1 + (roam ? roam.swimAmt * 0.65 : 0));
  var stroke = m.strokePhase;
  var strokeAmp = (name === "attack" || name === "feed" ? 1.5 : 1) * amp *
    (1 + (roam ? roam.swimAmt * 0.35 : 0));
  refs.flippers.forEach(function(f){
    var phase = stroke + f.phase;
    f.pivot.rotation.z = f.baseZ + Math.sin(phase) * f.ampZ * strokeAmp
                         - f.side * retract * (f.retract || 0);
    f.pivot.rotation.x = (f.baseX || 0) + Math.cos(phase) * f.ampX * strokeAmp;
  });
  /* wings flap harder while travelling / attacking */
  var flapBoost = 1 + (roam ? roam.swimAmt * 0.7 : 0) +
    (name === "attack" || name === "tap" || name === "victory" ? 0.8 : 0);
  refs.wings.forEach(function(w){
    w.pivot.rotation.z = w.side * (w.base +
      Math.sin(t * w.speed * speed * flapBoost + w.phase) * w.amp * amp *
      (0.55 + 0.45 * flapBoost));
  });
  refs.swayParts.forEach(function(sp){
    sp.obj.rotation[sp.axis] = sp.base + Math.sin(t * sp.speed * speed + sp.phase) * sp.amp * amp;
  });
  if(refs.tail) refs.tail.rotation.y = Math.sin(t*2.2*speed) * 0.3 * amp;
  refs.flames.forEach(function(fl, fi){
    if(fl.crystal){
      var pulse = 1 + Math.sin(t*3.4 + fi) * 0.12;
      fl.g.scale.set(pulse, pulse * (fl.g.geometry && fl.g.geometry.type === "OctahedronGeometry" ? 1.5 : 1), pulse);
      if(fl.light) fl.light.intensity = 3 + Math.sin(t*4.2 + fi)*0.9;
    } else {
      var flick = 1 + Math.sin(t*11 + fi*2) * 0.14 + Math.sin(t*23 + fi) * 0.08;
      fl.g.scale.set(flick, 1 + Math.sin(t*13 + fi)*0.18, flick);
      if(fl.light) fl.light.intensity = 3.6 + Math.sin(t*17 + fi*3)*1.2;
    }
  });

  /* blink */
  if(t > m.blinkNext){ m.blinkT = 0; m.blinkNext = t + 2.3 + Math.random()*2.6; }
  var eyeScaleY = 1.12;
  if(m.blinkT >= 0){
    m.blinkT += dt;
    var bp = m.blinkT / 0.22;
    if(bp >= 1){ m.blinkT = -1; }
    else eyeScaleY = 1.12 * (1 - 0.88*Math.sin(bp*Math.PI));
  }
  refs.eyes.forEach(function(eye){ eye.scale.y = eyeScaleY/1.12 * (eye.userData.baseY || 1.12); });

  /* shield bubble */
  var shieldTarget = m.shieldOn ? 1 : 0;
  m.shieldAmt += (shieldTarget - m.shieldAmt) * Math.min(1, dt*7);
  if(m.shieldAmt > 0.02){
    m.shield.visible = true;
    var pulse = 1 + Math.sin(t*2.6) * 0.025 * amp;
    m.shield.scale.setScalar(Math.max(0.001, easeBack(clamp(m.shieldAmt,0,1))) * pulse);
    m.shield.rotation.y = t*0.35*speed;
    m.shield.position.set(roam ? roam.x : 0, (roam ? roam.y : 0) + 0.02, roam ? roam.z : 0);
  } else {
    m.shield.visible = false;
  }

  /* boss camera push-in */
  var bossTarget = m.boss ? 1 : 0;
  m.bossAmt += (bossTarget - m.bossAmt) * Math.min(1, dt*2.6);
  var relX = roam ? roam.x - m.bounds.centerX : 0;
  m.camera.position.set(
    cfg.cam[0] + relX * 0.2 + Math.sin(m.dragYaw) * 0.55,
    cfg.cam[1] + (roam ? roam.y * 0.12 : 0) + m.bossAmt*0.12,
    cfg.cam[2] - m.bossAmt*0.68);
  m.camera.lookAt(relX * 0.32, 0.02 + (roam ? roam.y * 0.18 : 0), 0);

  /* evolution ring + light */
  if(name === "evolve"){
    m.evoRing.material.opacity = 0.9 * Math.sin(ap*Math.PI);
    var rs = 0.55 + ap*0.95;
    m.evoRing.scale.set(rs, rs, 1);
    m.evoRing.position.set(roam ? roam.x : 0,
      (roam ? roam.y : 0) - 0.85 + ap*1.7, roam ? roam.z : 0);
    m.evoRing.rotation.z = ap*2.4;
    m.evoLight.intensity = 16 * Math.sin(ap*Math.PI);
  } else {
    m.evoRing.material.opacity = 0;
    m.evoLight.intensity = 0;
  }

  /* contact shadow follows height */
  var hgt = clamp(root.position.y + 0.2, 0, 0.85);
  m.contact.material.opacity = 0.52 - hgt*0.34;
  var cs = (roam ? 0.82 : 1) * (1 - hgt*0.16);
  m.contact.scale.set(cs, cs, 1);
  m.contact.position.x = roam ? roam.x : 0;
  m.contact.position.z = roam ? roam.z : 0;

  updateParticles(m, dt, name, ap);
}

function updateParticles(m, dt, actionName, ap){
  var simple = motion === "simple";
  /* bubbles */
  var bp = m.bubbles.pos;
  var bubbleCount = simple ? Math.ceil(m.bubbles.n/2) : m.bubbles.n;
  m.bubbles.points.geometry.setDrawRange(0, bubbleCount);
  var ambCfg = petCfg(m.pet).ambient;
  for(var i = 0; i < m.bubbles.n; i++){
    var s = m.bubbleSeed[i];
    s.y += dt * s.sp * ambCfg.rise * (simple ? 0.6 : 1);
    if(s.y > 1.75) s.y = -1.05;
    bp[i*3] = s.x * (1 + (m.viewShiftFrac || 0) * 2.2) + (m.viewShiftWorld || 0) * 0.6 +
      Math.sin(m.time*1.3 + s.ph) * ambCfg.sway;
    bp[i*3 + 1] = s.y;
    bp[i*3 + 2] = s.z;
  }
  m.bubbles.points.geometry.attributes.position.needsUpdate = true;

  /* spray */
  if(m.sprayData){
    var sp = m.spray.pos, alive = 0;
    for(var j = 0; j < m.sprayData.length; j++){
      var p = m.sprayData[j];
      p.age += dt;
      if(p.age < p.life){
        alive++;
        p.vy -= petCfg(m.pet).spray.gravity*dt;
        p.x += p.vx*dt; p.y += p.vy*dt; p.z += p.vz*dt;
      } else {
        p.y = -10;
      }
      sp[j*3] = p.x; sp[j*3 + 1] = p.y; sp[j*3 + 2] = p.z;
    }
    m.spray.points.geometry.attributes.position.needsUpdate = true;
    m.spray.points.material.opacity = 0.9;
    if(!alive){ m.sprayData = null; m.spray.points.visible = false; }
  }

  /* heal sparkles */
  if(actionName === "heal"){
    m.sparkles.points.visible = true;
    var kp = m.sparkles.pos;
    for(var k = 0; k < m.sparkles.n; k++){
      var a = k/m.sparkles.n * Math.PI*2 + m.time*1.8;
      var rise = ((m.time*0.55 + k*0.173) % 1);
      kp[k*3] = (m.roam ? m.roam.x : 0) + Math.cos(a) * (0.75 + 0.25*Math.sin(k*2.7));
      kp[k*3 + 1] = (m.roam ? m.roam.y : 0) - 0.85 + rise*2.1;
      kp[k*3 + 2] = (m.roam ? m.roam.z : 0) + Math.sin(a) * 0.85;
    }
    m.sparkles.points.geometry.attributes.position.needsUpdate = true;
    m.sparkles.points.material.opacity = 0.95 * Math.sin(ap*Math.PI);
  } else {
    m.sparkles.points.visible = false;
  }

  /* mouth bubble puffs */
  var pp = m.puffs.pos, puffAlive = 0;
  for(var q = 0; q < m.puffData.length; q++){
    var pf = m.puffData[q];
    if(pf.age < pf.life){
      puffAlive++;
      pf.age += dt;
      pf.x += pf.vx*dt + Math.sin(m.time*5 + pf.ph) * 0.05*dt;
      pf.y += pf.vy*dt;
      if(pf.y > 1.8) pf.age = pf.life;
    }
    pp[q*3] = pf.x; pp[q*3 + 1] = pf.age < pf.life ? pf.y : -10; pp[q*3 + 2] = pf.z;
  }
  m.puffs.points.geometry.attributes.position.needsUpdate = true;
  m.puffs.points.visible = puffAlive > 0;
}

function renderMount(m, dt){
  if(failed || !m.refs) return;
  resizeMount(m);
  if(motion === "reduced"){
    /* calm static pose; drag still re-renders */
    var keepTime = m.time;
    m.time = 1.2;
    poseMount(m, 0);
    m.time = keepTime;
  } else {
    m.time += dt;
    poseMount(m, dt);
  }
  try{
    m.renderer.render(m.scene, m.camera);
  }catch(e){
    failed = true;
    if(m.el) m.el.classList.remove("has-3d");
  }
}

function anyVisible(){
  return Object.keys(mounts).some(function(k){ return mounts[k].visible; });
}
function loop(now){
  rafId = 0;
  if(failed || motion === "reduced" || document.hidden || !anyVisible()) return;
  var dt = Math.min(0.05, lastT ? (now - lastT)/1000 : 0.016);
  lastT = now;
  Object.keys(mounts).forEach(function(k){
    var m = mounts[k];
    if(m.visible) renderMount(m, dt);
  });
  rafId = requestAnimationFrame(loop);
}
function ensureLoop(){
  if(rafId || failed || motion === "reduced") return;
  lastT = 0;
  rafId = requestAnimationFrame(loop);
}
document.addEventListener("visibilitychange", function(){
  if(!document.hidden) ensureLoop();
});

/* ---------- public API ---------- */
window.Turtle3D = {
  failed:false,
  mount:function(mode, el, opts){
    if(failed || !el || !MODE_CFG[mode]) return false;
    opts = opts || {};
    var m = mounts[mode];
    if(m){
      /* adopt the existing canvas into the freshly rendered slot */
      el.appendChild(m.canvas);
      el.classList.add("has-3d");
      m.el = el;
      if(opts.zoneEl) m.zoneEl = opts.zoneEl;
      var petChanged = false;
      if(opts.pet && PET_CFG[opts.pet] && opts.pet !== m.pet){
        m.pet = opts.pet; petChanged = true; applyPetColors(m);
      }
      var bgChanged = !!(opts.background && isBgId(opts.background) && opts.background !== m.bg);
      if(bgChanged) m.bg = opts.background;
      if(petChanged || bgChanged) rebuildHabitat(m);
      if(opts.onTapTurtle) m.onTapTurtle = opts.onTapTurtle;
      if(opts.onTapPoint) m.onTapPoint = opts.onTapPoint;
      if(m.roam) m.w = 0; /* re-measure the roam bounds for the new slot */
      var stage = clamp(opts.stage || m.stage, 1, 5);
      var acc = opts.acc == null ? m.acc : opts.acc;
      if(petChanged || stage !== m.stage || acc !== m.acc){
        m.stage = stage; m.acc = acc;
        buildMountModel(m);
      }
      resizeMount(m);
      renderMount(m, 0);
      ensureLoop();
      return true;
    }
    m = createMount(mode, el, opts);
    if(!m){
      this.failed = true;
      if(opts.onFail) opts.onFail();
      return false;
    }
    mounts[mode] = m;
    ensureLoop();
    return true;
  },
  action:function(mode, name){
    var m = mounts[mode];
    if(m) startAction(m, name);
  },
  setStage:function(stage){
    stage = clamp(stage || 1, 1, 5);
    Object.keys(mounts).forEach(function(k){
      var m = mounts[k];
      if(m.stage !== stage){
        m.stage = stage;
        buildMountModel(m);
        if(m.roam){
          if(isGround(m.pet, stage)){ m.roam.y = m.bounds.eggY; m.roam.toY = m.bounds.eggY; }
          computeBounds(m);
        }
        renderMount(m, 0);
      }
    });
    ensureLoop();
  },
  /* Switch the chosen pet everywhere: model, habitat, colours.
     stage/acc/bg describe the incoming pet. */
  setPet:function(pet, stage, acc, bg){
    if(!PET_CFG[pet]) return;
    Object.keys(mounts).forEach(function(k){
      var m = mounts[k];
      var changed = m.pet !== pet;
      m.pet = pet;
      m.stage = clamp(stage || 1, 1, 5);
      m.acc = acc || "";
      var bgChanged2 = !!(bg && isBgId(bg) && bg !== m.bg);
      if(bgChanged2) m.bg = bg;
      if(changed) applyPetColors(m);
      buildMountModel(m);
      if(changed || bgChanged2) rebuildHabitat(m);
      if(m.roam){
        if(isGround(pet, m.stage)){ m.roam.y = m.bounds.eggY; m.roam.toY = m.bounds.eggY; }
        else if(m.roam.y < m.bounds.minY || m.roam.y > m.bounds.maxY){
          m.roam.y = m.roam.toY = clamp(0.25, m.bounds.minY, m.bounds.maxY);
        }
        computeBounds(m);
      }
      renderMount(m, 0);
    });
    ensureLoop();
  },
  setBackground:function(bg){
    if(!isBgId(bg)) return;
    Object.keys(mounts).forEach(function(k){
      var m = mounts[k];
      if(MODE_CFG[m.mode].ocean && m.bg !== bg){
        m.bg = bg;
        rebuildHabitat(m);
      } else if(isBgId(bg)) m.bg = bg;
    });
    ensureLoop();
  },
  setAcc:function(acc){
    Object.keys(mounts).forEach(function(k){
      var m = mounts[k];
      if(m.acc !== acc){
        m.acc = acc || "";
        buildMountModel(m);
        renderMount(m, 0);
      }
    });
    ensureLoop();
  },
  setMotion:function(next){
    motion = (next === "simple" || next === "reduced") ? next : "full";
    Object.keys(mounts).forEach(function(k){
      var m = mounts[k];
      m.w = 0; /* force resize for the new pixel-ratio cap */
      if(m.roam && motion === "reduced"){
        /* gentle in-place idle: back to the centre, facing us */
        m.roam.x = m.roam.toX = m.bounds.centerX;
        m.roam.y = m.roam.toY = isGround(m.pet, m.stage) ? m.bounds.eggY : 0.25; m.roam.z = m.roam.toZ = 0;
        m.roam.yaw = MODE_CFG[m.mode].yaw;
        m.roam.state = "pause"; m.roam.t = 0; m.roam.dur = 9999;
        m.roam.bank = m.roam.pitch = m.roam.eggRoll = m.roam.swimAmt = 0;
      }
      if(m.roam && motion !== "reduced" && m.roam.dur > 9000) m.roam.dur = rand(0.8, 1.8);
      if(m.visible) renderMount(m, 0);
    });
    ensureLoop();
  },
  /* Swim to a point given as fractions of the canvas (feeding). */
  swimTo:function(mode, fx, fy, opts){
    var m = mounts[mode];
    if(!m || !m.roam || motion === "reduced") return false;
    var x = (fx - 0.5) * m.bounds.visibleW;
    var y = (0.5 - fy) * m.bounds.visibleH + 0.05;
    setRoamTarget(m, x, y, 0.05, !!(opts && opts.fast));
    ensureLoop();
    return true;
  },
  /* Where the turtle is, as canvas fractions (hearts, food target). */
  screenPos:function(mode){
    var m = mounts[mode];
    if(!m || !m.roam) return { x:0.5, y:0.5 };
    return {
      x:clamp(0.5 + m.roam.x / m.bounds.visibleW - (m.viewShiftFrac || 0), 0.04, 0.96),
      y:clamp(0.5 - (m.roam.y + 0.1) / m.bounds.visibleH, 0.06, 0.94)
    };
  },
  /* Render one stage of the actual model to a PNG data URL — the
     evolution-route thumbnails are baked from this so the route, the
     pet home and the battle hero are the same character. */
  snapshot:function(pet, stage, size){
    if(!PET_CFG[pet]){ size = stage; stage = pet; pet = "turtle"; }
    stage = clamp(stage || 1, 1, 5);
    size = size || 512;
    var pcfg = petCfg(pet);
    var renderer;
    try{
      renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true,
        preserveDrawingBuffer:true, powerPreference:"low-power" });
    }catch(e){ return null; }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40);
    camera.position.set(0.55, 0.72, 5.75);
    camera.lookAt(0, 0.02, 0);
    scene.add(new THREE.HemisphereLight(pcfg.light.hemiSky, pcfg.light.hemiGround, 1.38));
    var key = new THREE.DirectionalLight(pcfg.light.key, 2.55);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -2.4; key.shadow.camera.right = 2.4;
    key.shadow.camera.top = 2.6; key.shadow.camera.bottom = -2;
    key.shadow.camera.near = 1; key.shadow.camera.far = 14;
    key.shadow.bias = -0.002;
    scene.add(key);
    var rim = new THREE.DirectionalLight(pcfg.light.rim, 0.95);
    rim.position.set(-4, 2.2, -3.5);
    scene.add(rim);
    var fill = new THREE.DirectionalLight(0xffffff, 0.55);
    fill.position.set(-2, 1, 5);
    scene.add(fill);
    var contact = new THREE.Mesh(
      new THREE.PlaneGeometry(3.5, 1.6),
      new THREE.MeshBasicMaterial({ map:shadowTexture(), transparent:true, opacity:0.45, depthWrite:false }));
    contact.rotation.x = -Math.PI/2;
    contact.position.y = -1.04;
    scene.add(contact);
    var refs = buildPet(pet, stage);
    refs.root.rotation.y = 0.4;
    refs.root.position.y = refs.hoverY || 0;
    refs.root.scale.setScalar(stageScale(pet, stage) * 1.02);
    /* gentle idle pose so thumbnails match the live look */
    refs.flippers.forEach(function(f){
      f.pivot.rotation.z = f.baseZ + f.ampZ * (f.front ? 0.55 : -0.55);
      f.pivot.rotation.x = (f.baseX || 0) + f.ampX * (f.front ? 0.4 : -0.4);
    });
    refs.wings.forEach(function(w){
      w.pivot.rotation.z = w.side * (w.base + w.amp * 0.35);
    });
    if(refs.head) refs.head.rotation.y = -0.18;
    scene.add(refs.root);
    renderer.render(scene, camera);
    var url = renderer.domElement.toDataURL("image/png");
    disposeGroup(refs.root);
    renderer.dispose();
    if(renderer.forceContextLoss) renderer.forceContextLoss();
    return url;
  },
  consumeDrag:function(){
    var m = mounts.home;
    if(m && m.suppressClick){ m.suppressClick = false; return true; }
    return false;
  }
};
})();
