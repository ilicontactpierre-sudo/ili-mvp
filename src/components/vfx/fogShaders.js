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
