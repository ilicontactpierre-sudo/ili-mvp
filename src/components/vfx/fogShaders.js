// Programmes graphiques (WebGL2) du brouillard fluide — étape 3 du chantier des effets
// (30/11/2026). Repris du laboratoire (version 1795623183-ae00, `GLSL_V`, `HEAD`, `FS`),
// en ne gardant QUE la partie brouillard (le labo partageait ces programmes avec la
// fumée, le feu et la machine : `uKind`). Le feu et la machine ajouteront la leur à
// l'étape 5. Résultat identique au labo, pixel par pixel (banc de Claude, vrai Chrome),
// jusqu'à l'étape 4 ter : la fonction de hasard a changé (voir `hash` plus bas), le
// caractère est le même, les motifs sont placés autrement.
//
// Simulation : grille d'air basse résolution (vitesse), vorticité (petits tourbillons),
// pression (écoulement réaliste), puis la brume est transportée et revient lentement
// vers une brume de fond vivante, plus lentement dans la zone du texte.

export const FOG_VERTEX = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2. - 1., 0, 1); }`

export const FOG_HEAD = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform vec2 uT; uniform float uDt, uAspect, uTime;
uniform vec4 uLine, uZone; uniform float uLineR, uLineOn, uZoneOn;
// Geste du changement de segment : jusqu'à 3 bouffées (x, décalage y, rayon, rotation) et leur intensité du moment
uniform vec4 uP0, uP1, uP2; uniform vec3 uPw; uniform float uSeed;
float hash(vec2 p); float noise(vec2 p);
// zone du texte : ovale autour du texte réel (pas de la largeur de l'écran), bord irrégulier qui bouge
float zoneW(vec2 uv){ vec2 p = vec2(uv.x * uAspect, uv.y); vec2 c = vec2(uZone.x * uAspect, uZone.y);
  vec2 d = (p - c) / vec2(uZone.z * uAspect + .06, uZone.w + .05);
  float n = noise(p * 5. + vec2(uTime * .23, -uTime * .17) + uSeed) * .6 + noise(p * 11. - uTime * .31 - uSeed) * .4;
  return exp(-dot(d, d) * (1.2 + 1.6 * n)) * uZoneOn; }
float lineW(vec2 uv){ vec2 p = vec2(uv.x * uAspect, uv.y), a = vec2(uLine.x * uAspect, uLine.y), b = vec2(uLine.z * uAspect, uLine.w);
  vec2 ab = b - a; float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-5), 0., 1.); float d = length(p - (a + ab * t));
  return exp(-d * d / (uLineR * uLineR)) * (1. - pow(abs(t - .5) * 2., 3.)) * uLineOn; }
// Hasard des motifs (étape 4 ter, 02/12/2026). Celui du labo multipliait par de grands
// nombres (× 456) puis amplifiait l'erreur d'arrondi environ cent fois : sur la puce
// Mali-G715 du Pixel de Pierre, un même point du motif recevait deux valeurs de part et
// d'autre d'une ligne (« couture » verticale qui glisse). Version retenue par Pierre sur
// son téléphone (« E ») : coordonnées bornées, petits multiplicateurs (méthode « sans
// sinus » de Dave Hoskins). Pas de calcul en nombres entiers : sur cette puce, ils ne
// dessinaient rien du tout (essais B et C du 01/12).
float hash(vec2 p){ p = mod(p, 1024.); vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
`

export const FOG_PROGRAMS = {
  // La ligne lue pousse l'air ; la zone du texte chasse la brume pendant que le texte bouge ;
  // le geste (bouffées) ; un mouvement de fond par remous, sans courant d'ensemble.
  force: `uniform sampler2D uVel; uniform vec2 uLineVel; uniform float uForce, uAmb, uChase;
  void main(){ vec2 v = texture(uVel, vUv).xy; float w = lineW(vUv);
    float z = zoneW(vUv) * uLineOn;
    vec2 out_ = vec2((vUv.x - .5) * .7, sign(vUv.y - uLine.y) * (.4 + 3. * abs(vUv.y - uLine.y)));
    float irr = .35 + 1.3 * noise(vUv * vec2(9., 15.) + uTime * 1.7 + uSeed);
    v += out_ * z * irr * uChase * 26. * uDt * 60. * .1;
    v += (uLineVel - v) * clamp(w * uForce * .35, 0., 1.) * .45;
    vec2 pp = vec2(vUv.x * uAspect, vUv.y);
    for (int i = 0; i < 3; i++) {
      vec4 P = i == 0 ? uP0 : i == 1 ? uP1 : uP2; float pw = i == 0 ? uPw.x : i == 1 ? uPw.y : uPw.z;
      if (pw <= 0.) continue;
      vec2 rel = pp - vec2(P.x * uAspect, uLine.y + P.y); float d2 = dot(rel, rel), r2 = P.z * P.z;
      float w = exp(-d2 / r2); vec2 n = rel / (sqrt(d2) + 1e-3);
      v += (n * (1. - abs(P.w)) + vec2(-n.y, n.x) * P.w) * w * pw * uDt * 60. * .9;
    }
    vec2 p = vUv * vec2(uAspect, 1.) * 6.2832; float t = uTime;
    // psi = .6 sin(1.3x+.21t) sin(1.9y-.17t) + .4 sin(2.7x-.23t+1.) sin(1.1y+.29t)   ->  v = (dpsi/dy, -dpsi/dx)
    vec2 a = vec2(.6 * 1.9 * sin(1.3 * p.x + .21 * t) * cos(1.9 * p.y - .17 * t) + .4 * 1.1 * sin(2.7 * p.x - .23 * t + 1.) * cos(1.1 * p.y + .29 * t),
                -(.6 * 1.3 * cos(1.3 * p.x + .21 * t) * sin(1.9 * p.y - .17 * t) + .4 * 2.7 * cos(2.7 * p.x - .23 * t + 1.) * sin(1.1 * p.y + .29 * t)));
    v += a * uAmb * uDt * 2.2; o = vec4(v, 0, 1); }`,
  curl: `uniform sampler2D uVel;
  void main(){ float L = texture(uVel, vUv - vec2(uT.x, 0)).y, R = texture(uVel, vUv + vec2(uT.x, 0)).y, T = texture(uVel, vUv + vec2(0, uT.y)).x, B = texture(uVel, vUv - vec2(0, uT.y)).x;
    o = vec4(.5 * (R - L - T + B), 0, 0, 1); }`,
  vort: `uniform sampler2D uVel, uCurl; uniform float uC;
  void main(){ float L = texture(uCurl, vUv - vec2(uT.x, 0)).x, R = texture(uCurl, vUv + vec2(uT.x, 0)).x, T = texture(uCurl, vUv + vec2(0, uT.y)).x, B = texture(uCurl, vUv - vec2(0, uT.y)).x, C = texture(uCurl, vUv).x;
    vec2 f = .5 * vec2(abs(T) - abs(B), abs(R) - abs(L)); f /= length(f) + 1e-4; f *= uC * C; f.y *= -1.;
    o = vec4(clamp(texture(uVel, vUv).xy + f * uDt, -300., 300.), 0, 1); }`,
  div: `uniform sampler2D uVel;
  void main(){ float L = texture(uVel, vUv - vec2(uT.x, 0)).x, R = texture(uVel, vUv + vec2(uT.x, 0)).x, T = texture(uVel, vUv + vec2(0, uT.y)).y, B = texture(uVel, vUv - vec2(0, uT.y)).y;
    o = vec4(.5 * (R - L + T - B), 0, 0, 1); }`,
  // Recopie d'une texture (avec un facteur) : sert aussi à changer de taille sans à-coup.
  scale: `uniform sampler2D uSrc; uniform float uK; void main(){ o = texture(uSrc, vUv) * uK; }`,
  jacobi: `uniform sampler2D uP, uDiv;
  void main(){ float L = texture(uP, vUv - vec2(uT.x, 0)).x, R = texture(uP, vUv + vec2(uT.x, 0)).x, T = texture(uP, vUv + vec2(0, uT.y)).x, B = texture(uP, vUv - vec2(0, uT.y)).x;
    o = vec4((L + R + T + B - texture(uDiv, vUv).x) * .25, 0, 0, 1); }`,
  grad: `uniform sampler2D uP, uVel;
  void main(){ float L = texture(uP, vUv - vec2(uT.x, 0)).x, R = texture(uP, vUv + vec2(uT.x, 0)).x, T = texture(uP, vUv + vec2(0, uT.y)).x, B = texture(uP, vUv - vec2(0, uT.y)).x;
    o = vec4(texture(uVel, vUv).xy - vec2(R - L, T - B) * .5, 0, 1); }`,
  advect: `uniform sampler2D uVel, uSrc; uniform float uDiss;
  void main(){ o = texture(uSrc, vUv - uDt * texture(uVel, vUv).xy * uT) / (1. + uDiss * uDt); }`,
  // La brume : transportée par l'air, revient vers la brume de fond (plus lentement sur le
  // texte), et s'éclaircit autour du texte quand il bouge.
  dye: `uniform sampler2D uVel, uSrc; uniform vec2 uSimT; uniform float uRelax, uDens, uCut, uSlow;
  float baseFog(vec2 uv){ vec2 p = vec2(uv.x * uAspect * 1.2, uv.y * 2.4) + vec2(3.1, 8.3);
    vec2 q = vec2(fbm(p * .7 + vec2(uTime * .05, uTime * .015)), fbm(p * .7 + vec2(4.1, 2.7) - vec2(uTime * .04, 0.)));
    float n = fbm(p + 1.1 * q + vec2(uTime * .07, 0.));
    return (.42 + .58 * smoothstep(.15, .8, n)) * mix(1., .62, smoothstep(0., 1., uv.y)) * uDens; }
  void main(){ vec2 c = vUv - uDt * texture(uVel, vUv).xy * uSimT;
    float nb = (texture(uSrc, c + vec2(uT.x, 0)).x + texture(uSrc, c - vec2(uT.x, 0)).x + texture(uSrc, c + vec2(0, uT.y)).x + texture(uSrc, c - vec2(0, uT.y)).x);
    float d = texture(uSrc, c).x * .6 + nb * .1;
    float z = zoneW(vUv);
    d += (baseFog(vUv) - d) * min(1., uRelax * mix(1., uSlow, z) * uDt);
    d -= uCut * z * uLineOn * d * uDt * 2.2;
    o = vec4(max(d, 0.), 0, 0, 1); }`,
  init: `uniform float uDens;
  float fogInit(vec2 uv){ vec2 p = vec2(uv.x * uAspect * 1.2, uv.y * 2.4) + vec2(3.1, 8.3); vec2 q = vec2(fbm(p * .7), fbm(p * .7 + vec2(4.1, 2.7)));
    return (.42 + .58 * smoothstep(.15, .8, fbm(p + .9 * q))) * mix(1., .62, smoothstep(0., 1., uv.y)) * uDens * (1. - .55 * zoneW(uv)); }
  void main(){ o = vec4(fogInit(vUv), 0, 0, 1); }`,
  show: `uniform sampler2D uSrc; uniform vec3 uCol; uniform float uOp;
  void main(){ vec2 e = uT * 1.5;
    float l = texture(uSrc, vUv - vec2(e.x, 0)).x, r = texture(uSrc, vUv + vec2(e.x, 0)).x, b = texture(uSrc, vUv - vec2(0, e.y)).x, t = texture(uSrc, vUv + vec2(0, e.y)).x;
    float d = texture(uSrc, vUv).x * .4 + (l + r + b + t) * .15;
    float a = clamp(d, 0., 1.) * uOp;
    o = vec4(uCol * a, a); }`,
}

// ───────── Feu fluide (étape 5, 03/12/2026) ─────────
// Repris du laboratoire (`fogC`, sorte 2 = feu, version 1795623183-ae00) : même simulation
// que le brouillard (curl, vort, div, scale, jacobi, grad, advect inchangés), avec quatre
// programmes propres au feu. Ce sont les branches « feu » des programmes du labo
// (`uKind` = 2), sans les branches des autres sortes : le calcul est le même.
//  - force : l'air chaud monte et se tord un peu ; la gerbe pousse vers le haut ; jamais
//    d'emballement de vitesse. Le texte ne pousse PAS l'air du feu (labo : force 0).
//  - dye : la texture porte la fumée (x) et la chaleur (y) ; foyer au ras du bas, chaleur
//    inégale qui bouge (les langues), refroidissement en montant, par plaques.
//  - init : rien au départ (le feu prend).
//  - show : rampe de couleur du feu, lueur sur la page, fumée teintée par le feu, tramage.
//    Thème sombre : à mélanger en « écran » ; clair : en « produit » (calque du feu).
// Le hasard est celui de FOG_HEAD (règle du 03/12 : pas de grands multiplicateurs ni de
// nombres entiers, puce Mali-G715 du Pixel).
const FIRE_U = `uniform float uFHeat, uFBuoy, uFFlick, uFGlow, uFPool, uFLT, uFGust; uniform vec4 uFire, uFBurst;
`
export const FIRE_PROGRAMS = {
  ...FOG_PROGRAMS,
  force: FIRE_U + `uniform sampler2D uVel, uDye; uniform float uAmb;
  void main(){ vec2 v = texture(uVel, vUv).xy;
    float T = texture(uDye, vUv).y;   // l'air chaud monte, et se tord un peu
    v.y += T * uFBuoy * uDt * 60. + exp(-pow((vUv.x - uFBurst.x) * uAspect / uFBurst.z, 2.)) * smoothstep(.3, 0., vUv.y) * uFBurst.y * uDt * 60. * .5;
    v.x += ((noise(vUv * vec2(7., 3.) + vec2(0., -uTime * .9)) - .5) * 1.4 * uFBuoy + uFGust * 3.) * T * uDt * 60.;
    vec2 p = vUv * vec2(uAspect, 1.) * 6.2832; float t = uTime;
    v *= min(1., 26. / max(length(v), 1e-3));   // jamais d'emballement de vitesse
    vec2 a = vec2(.6 * 1.9 * sin(1.3 * p.x + .21 * t) * cos(1.9 * p.y - .17 * t) + .4 * 1.1 * sin(2.7 * p.x - .23 * t + 1.) * cos(1.1 * p.y + .29 * t),
                -(.6 * 1.3 * cos(1.3 * p.x + .21 * t) * sin(1.9 * p.y - .17 * t) + .4 * 2.7 * cos(2.7 * p.x - .23 * t + 1.) * sin(1.1 * p.y + .29 * t)));
    v += a * uAmb * uDt * 2.2; o = vec4(v, 0, 1); }`,
  dye: FIRE_U + `uniform sampler2D uVel, uSrc; uniform vec2 uSimT;
  void main(){ vec2 c = vUv - uDt * texture(uVel, vUv).xy * uSimT;
    vec4 nb4 = texture(uSrc, c + vec2(uT.x, 0)) + texture(uSrc, c - vec2(uT.x, 0)) + texture(uSrc, c + vec2(0, uT.y)) + texture(uSrc, c - vec2(0, uT.y));
    vec4 s = vec4(texture(uSrc, c).x * .8 + nb4.x * .05, texture(uSrc, c).y * .9 + nb4.y * .025, 0, 0);   // la chaleur se diffuse, la fumée garde ses volutes
    float T = s.y, sm = s.x, x = vUv.x * uAspect;
    // foyer : bande au ras du bas de l'écran, chaleur inégale qui bouge (d'où les langues)
    float src = smoothstep(uFire.x, 0., vUv.y) * (.08 + .92 * smoothstep(.3, .85, noise(vec2(x * uFire.y, uTime * .4)) * .7 + noise(vec2(x * uFire.y * 2.3 + 5., uTime * .8)) * .3));
    if (uFire.z > 0.) src *= exp(-pow((vUv.x - .5) * uAspect / uFire.z, 2.));
    T += src * uFHeat * uFFlick * uDt * 9. + exp(-pow((vUv.x - uFBurst.x) * uAspect / uFBurst.z, 2.)) * smoothstep(uFire.x * 1.6, 0., vUv.y) * uFBurst.y * uDt * 16.;
    float Tn = T * exp(-uDt * uFire.w * 1.05 * (.5 + noise(vUv * vec2(9., 5.) + vec2(0., -uTime * 1.3)))) - uDt * .05;   // refroidit en montant, par plaques, en douceur
    Tn = max(Tn, 0.); sm += (T - Tn) * 1.1; T = Tn;
    sm *= 1. - uDt * .3;
    o = vec4(max(sm, 0.), clamp(T, 0., 1.6), 0, 1); }`,
  init: `void main(){ o = vec4(0, 0, 0, 1); }`,
  show: FIRE_U + `uniform sampler2D uSrc;
  vec3 ramp(float h){ vec3 c = mix(vec3(0.), vec3(.45, .04, .0), smoothstep(.02, .3, h)); c = mix(c, vec3(1., .3, .03), smoothstep(.25, .62, h));
    c = mix(c, vec3(1., .6, .16), smoothstep(.6, .95, h)); return mix(c, vec3(1., .84, .55), smoothstep(1., 1.4, h)); }
  void main(){ vec4 s = texture(uSrc, vUv); float T = s.y, sm = s.x;
    vec2 e3 = uT * 3.; float smb = (sm * 2. + texture(uSrc, vUv + vec2(e3.x, 0)).x + texture(uSrc, vUv - vec2(e3.x, 0)).x + texture(uSrc, vUv + vec2(0, e3.y)).x + texture(uSrc, vUv - vec2(0, e3.y)).x) / 6.;
    float sb = texture(uSrc, vUv - vec2(0, uT.y * 9.)).x, st = texture(uSrc, vUv + vec2(0, uT.y * 9.)).x;
    float lit = clamp(.5 + (st - sb) * .5, 0., 1.);   // le dessous des volutes reçoit la lueur, le dessus reste dans l'ombre
    float sa = smoothstep(0., 1., 1. - exp(-smb * 1.1));
    float y = vUv.y, cx = (vUv.x - .5) * uAspect;
    float pool = uFPool > .5 ? exp(-length(vec2(cx, y + .1)) * 2.3) : exp(-y * 2.6) * (.5 + .5 * exp(-cx * cx * 1.6));
    vec3 glow = vec3(1., .42, .1) * pool * uFGlow * uFFlick;          // la lumière du feu sur la page
    float e = smoothstep(.01, .5, T) * smoothstep(0., .12, T);
    float dith = (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 128.;  // tramage : supprime les bandes du dégradé
    if (uFLT < .5) o = vec4(ramp(T) * e * .8 + glow + mix(vec3(.24, .24, .25), vec3(.42, .26, .15), exp(-y * 3.2) * (.6 + .4 * lit)) * sa * .5 * (1. - smoothstep(.45, .74, y)) + dith, 1.);
    else { vec3 lf = mix(vec3(1., .72, .48), vec3(.98, .38, .08), smoothstep(.15, .9, T));
      vec3 c = mix(vec3(1.), lf, e * .9) * (1. - vec3(.05, .3, .6) * min(1., pool * uFGlow * uFFlick * .9)) * (1. - .3 * sa * (1. - smoothstep(.45, .74, y))); o = vec4(c + dith, 1.); } }`,
}

// ───────── Machine à fumée (étape 5 bis, 07/12/2026) ─────────
// Reprise du laboratoire (`fogC`, sorte 3 = machine, version 1795623183-ae00) : même
// simulation que le brouillard, avec les branches « machine » des programmes du labo
// (`uKind` = 3) et rien d'autre :
//  - force : la phrase qui défile pousse l'air (comme le brouillard, sans la chasse), le
//    geste du changement de segment, et jusqu'à 3 jets (attaque sèche « pschhh ») ;
//  - dye : la fumée garde ses volutes, s'efface lentement (pas de brume de fond), les
//    jets en injectent, la ligne lue y creuse un sillage irrégulier ;
//  - init : rien au départ ;
//  - show : fumée translucide, éclairée par-dessus, un peu plus claire autour du texte.
// Le hasard est celui de FOG_HEAD (règle du 03/12).
const MACHINE_J = `uniform vec4 uJ0, uJ1, uJ2; uniform vec3 uJw;
`
export const MACHINE_PROGRAMS = {
  ...FOG_PROGRAMS,
  force: MACHINE_J + `uniform sampler2D uVel; uniform vec2 uLineVel; uniform float uForce, uAmb;
  void main(){ vec2 v = texture(uVel, vUv).xy; float w = lineW(vUv);
    v += (uLineVel - v) * clamp(w * uForce, 0., 1.) * .45;
    vec2 pp = vec2(vUv.x * uAspect, vUv.y);
    for (int i = 0; i < 3; i++) {
      vec4 P = i == 0 ? uP0 : i == 1 ? uP1 : uP2; float pw = i == 0 ? uPw.x : i == 1 ? uPw.y : uPw.z;
      if (pw <= 0.) continue;
      vec2 rel = pp - vec2(P.x * uAspect, uLine.y + P.y); float d2 = dot(rel, rel), r2 = P.z * P.z;
      float w = exp(-d2 / r2); vec2 n = rel / (sqrt(d2) + 1e-3);
      v += (n * (1. - abs(P.w)) + vec2(-n.y, n.x) * P.w) * w * pw * uDt * 60. * .9;
    }
    for (int i = 0; i < 3; i++) {
      vec4 J = i == 0 ? uJ0 : i == 1 ? uJ1 : uJ2; float jw = i == 0 ? uJw.x : i == 1 ? uJw.y : uJw.z;
      if (jw <= 0.) continue;
      vec2 rel = pp - vec2(J.x * uAspect, J.y), dir = vec2(cos(J.z), sin(J.z)); float al = dot(rel, dir), ac = dot(rel, vec2(-dir.y, dir.x));
      float wj = exp(-ac * ac / (J.w * J.w) - al * al / (J.w * J.w * 10.));
      v += (dir * 42. * jw - v) * clamp(wj * .6, 0., 1.);
    }
    vec2 p = vUv * vec2(uAspect, 1.) * 6.2832; float t = uTime;
    vec2 a = vec2(.6 * 1.9 * sin(1.3 * p.x + .21 * t) * cos(1.9 * p.y - .17 * t) + .4 * 1.1 * sin(2.7 * p.x - .23 * t + 1.) * cos(1.1 * p.y + .29 * t),
                -(.6 * 1.3 * cos(1.3 * p.x + .21 * t) * sin(1.9 * p.y - .17 * t) + .4 * 2.7 * cos(2.7 * p.x - .23 * t + 1.) * sin(1.1 * p.y + .29 * t)));
    v += a * uAmb * uDt * 2.2; o = vec4(v, 0, 1); }`,
  dye: MACHINE_J + `uniform sampler2D uVel, uSrc; uniform vec2 uSimT; uniform float uRelax, uDens, uCut, uSlow;
  void main(){ vec2 c = vUv - uDt * texture(uVel, vUv).xy * uSimT;
    float nb = (texture(uSrc, c + vec2(uT.x, 0)).x + texture(uSrc, c - vec2(uT.x, 0)).x + texture(uSrc, c + vec2(0, uT.y)).x + texture(uSrc, c - vec2(0, uT.y)).x);
    float d = texture(uSrc, c).x * .82 + nb * .045;
    float z = zoneW(vUv);
    d += (0. - d) * min(1., uRelax * mix(1., uSlow, z) * uDt);   // pas de brume de fond : la fumée s'efface lentement
    vec2 pp = vec2(vUv.x * uAspect, vUv.y);
    for (int i = 0; i < 3; i++) { vec4 J = i == 0 ? uJ0 : i == 1 ? uJ1 : uJ2; float jw = i == 0 ? uJw.x : i == 1 ? uJw.y : uJw.z; if (jw <= 0.) continue;
      vec2 rel = pp - vec2(J.x * uAspect, J.y); d += exp(-dot(rel, rel) / (J.w * J.w * 2.)) * jw * uDt * 1.8 * uDens; }
    d -= uCut * lineW(vUv) * (.3 + 1.1 * noise(vUv * vec2(7., 24.) + uTime * .8 + uSeed)) * d * uDt * 2.5;
    o = vec4(max(d, 0.), 0, 0, 1); }`,
  init: `void main(){ o = vec4(0, 0, 0, 1); }`,
  show: `uniform sampler2D uSrc; uniform vec3 uCol; uniform float uOp;
  void main(){ vec2 e = uT * 1.5;
    float l = texture(uSrc, vUv - vec2(e.x, 0)).x, r = texture(uSrc, vUv + vec2(e.x, 0)).x, b = texture(uSrc, vUv - vec2(0, e.y)).x, t = texture(uSrc, vUv + vec2(0, e.y)).x;
    float dd = texture(uSrc, vUv).x; float sl = clamp(((t - b) * 2.4 - (r - l) * .8) * .9, -1., 1.);
    float a = (1. - exp(-dd * 1.5)) * uOp * (1. - .45 * zoneW(vUv));
    vec3 col = uCol * mix(vec3(.86, .89, .95), vec3(1.05, 1.04, 1.02), .5 + .5 * sl);
    o = vec4(col * a, a); }`,
}
