// The HD view by the hour (Ray tracing in the Effects menu, stuntsFx.hour; ?hour=day|sunset|dusk|night|original): the light of the path-traced pictures, worked out by formula. Every face is lit by
// the sun (its angle to it, the shadow maps) and by the sky's own colour from the side the face looks to, so shade is blue, purple
// or dark green, not just darker; low light glances off grass and road towards the sun; then an exposure and a tone curve. No
// texture is read for any of it, nothing is random, and all of an hour's colours are uniforms: another hour recompiles nothing.
// Not chosen ('original'): nothing is made here, and every shader is the text it was. Chosen or left while the game runs: whoever writes a
// shader (hires-material.js, hires-view.js, hires-clouds.js) says so with StuntsLight.use, and writes it anew then.
'use strict';
(function (root) {
  const T = root.THREE, Q = root.location ? root.location.search : '', ASKED = (/[?&]hour=(day|sunset|dusk|night|original)\b/.exec(Q) || [])[1];
  if (!T) return;
  // Linear colours. hor, zen, glow: the sky at the horizon, overhead and round the sun; el, az: the sun's height and heading in
  // degrees (at night the moon's); sunC, sun: its colour and strength; sky: how much of the sky's light reaches the land (against
  // what the eye sees of it), mir: of it mirrored (the same but at night); exp: the exposure; haze: the most of the sky's colour the
  // far land takes. After sunset: stars: how bright; lamps: headlights, lit windows, tunnels' lamps; rod: a tint and how far the
  // colours fade towards it, as an eye sees by moonlight (in lamplight they come back); moon: its light is the moon's (?moon); halo: the glow round it so much stronger to the
  // eye than in the light it gives, so that a night sky is shaded as a day's is; eye: the sky as it is seen, overhead and at the horizon, so much of
  // the colours its light on the land is worked out from (a clear midday's: an arcade's blue, the land as it was); dim:
  // what dust, spray and smoke keep of their colours
  const HOURS = {
    day: { el: 32, az: 132, hor: [0.62, 0.8, 1], zen: [0.12, 0.35, 0.95], eye: [[0, 0.25, 0.45], [0.366, 0.765, 0.833]], glow: [1, 0.95, 0.85], sunC: [1, 0.9, 0.75], sun: 2.2, sky: 0.5, exp: 1.8, haze: 0.07 },
    // (the pictures' own sunset had sky: 0.55, sun: 3.2: its road was darker than the night's; the sky as it was, more of its light on the land)
    sunset: { el: 5, az: 132, hor: [1, 0.5, 0.25], zen: [0.12, 0.17, 0.45], glow: [1, 0.55, 0.2], sunC: [1, 0.55, 0.25], sun: 4.4, sky: 1.55, mir: 0.55, exp: 1.9, haze: 0.06 },
    // (the pictures' page had a dusk nobody was shown: its hues kept, its land lifted out of the black, by the sky's light, so night is no brighter)
    dusk: { el: 1.5, az: 132, hor: [0.46, 0.24, 0.4], zen: [0.028, 0.055, 0.18], glow: [0.95, 0.36, 0.2], sunC: [1, 0.35, 0.18], sun: 1.2, sky: 3.1, mir: 0.8, exp: 2.1, haze: 0.06, stars: 0.6, lamps: 1.35, dim: [0.3, 0.2, 0.28] },
    // (the moon as the sun, its light much stronger on the land than in the sky's own colours, as an eye used to the dark sees it)
    night: { el: 30, az: 132, hor: [0.0165, 0.0345, 0.081], zen: [0.0017, 0.0032, 0.0122], glow: [0.011, 0.0165, 0.027], sunC: [0.44, 0.7, 1.12], sun: 1.6, sky: 1.6, mir: 1.6, exp: 1.75, haze: 0.07, stars: 1, lamps: 2.1, rod: [0.6, 0.95, 1.5, 0.26], moon: 1, halo: 2.5, dim: [0.13, 0.21, 0.36] },
  };
  const MOON = [0.6, 1, 1.55], MOONS = clamp0(+(/[?&]moon=([\d.]+)/.exec(Q) || [])[1] || 2);   // (?moon=1|2|3: how strong the moonlight)
  function clamp0(v) { return Math.round(Math.min(3, Math.max(1, v))); }

  // ---- the sky, and the light it gives, once here and once below for the shaders ----
  const V = c => ({ value: new T.Vector3(...(c || [0, 0, 0])) }), F = v => ({ value: v }), V4 = () => ({ value: new T.Vector4() });
  const U = { liOn: F(0), liHor: V(), liZen: V(), liEye: { value: [new T.Vector3(1, 1, 1), new T.Vector3(1, 1, 1)] }, liGlow: V(), liSkyI: F(1), liSun: V(), liDir: V([0, 1, 0]), liG: V4(), liGd: V([0, 1, 0]), liLand: V(), liExp: F(1), liHaze: V(), liMir: F(1), liRod: V4(), liLamps: F(0), liPx: F(0.002), liShT: { value: new T.Vector4(5, 0.6, 12, 26) }, tThin: { value: null }, liThin: F(0), liGround: V(), liHead: V4(), liHeadL: { value: new T.Matrix4() }, liHeadM: { value: new T.Matrix4() }, tHead: { value: null }, liLamp: { value: [0, 1, 2, 3].map(() => new T.Vector4()) }, liLampD: { value: [0, 1, 2, 3].map(() => new T.Vector4()) }, liF0: V4(), liF3: V4(),
    liCar: { value: [new T.Matrix4(), new T.Matrix4()] }, liCarH: { value: [new T.Vector4(), new T.Vector4()] } };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // what the eye sees looking along d (a unit vector): pale at the horizon, deeper overhead, a glow round the sun
  function skyAt(d) {
    const h = Math.max(d.y, 0), m = Math.exp(-4 * h), s = Math.max(d.dot(U.liDir.value), 0), s8 = Math.pow(s, 8), g = s8 * 0.6 + Math.pow(s8, 8) * 2, [ez, eh] = U.liEye.value, a = U.liHor.value.clone().multiply(eh), z = U.liZen.value.clone().multiply(ez), l = U.liGlow.value;
    return new T.Vector3(z.x + (a.x - z.x) * m + l.x * g, z.y + (a.y - z.y) * m + l.y * g, z.z + (a.z - z.z) * m + l.z * g);
  }
  // The light a face turned to n gets from all of the sky it sees and the land below it (over pi, so times the palette's colour is
  // what comes back). The horizon's colour, the overhead's and the land's by the face's tilt alone (a curve fitted to the sum over
  // the half sphere); the glow's by its angle to the sun, a cosine rounded off at its foot (liG, liGd: GLOW below)
  function skyLight(n) {
    const y = n.y, A = ((((((-0.04015 * y + 0.00056) * y + 0.02146) * y - 0.00064) * y - 0.07127) * y + 0.05692) * y + 0.14791), B = 0.5 + 0.5 * y - A;
    const G = U.liG.value, t = n.dot(U.liGd.value) + G.z, g = G.x * (t + Math.sqrt(t * t + G.y)), k = U.liSkyI.value, a = U.liHor.value, z = U.liZen.value, l = U.liGlow.value, e = U.liLand.value, w = 0.5 - 0.5 * y;
    return new T.Vector3(k * (a.x * A + z.x * B + l.x * g) + e.x * w, k * (a.y * A + z.y * B + l.y * g) + e.y * w, k * (a.z * A + z.z * B + l.z * g) + e.z * w);
  }
  // (the glow's light by the sun's height, the half of it under the horizon left out: strength, the height it seems to come from,
  // how round its foot is, how far that is moved; fitted to the sum over the half sphere, within a fortieth of its most)
  const GLOW = [[1.5, 0.0977, 0.2141, 0.1431, 0.0167], [5, 0.1159, 0.235, 0.1418, 0.0181], [10, 0.1357, 0.2797, 0.143, 0.0207], [20, 0.1562, 0.4034, 0.1498, 0.0266], [32, 0.166, 0.578, 0.1583, 0.0328], [45, 0.1689, 0.789, 0.164, 0.0362], [60, 0.1693, 1.0473, 0.1658, 0.0369]];

  const SKY = `
uniform float liOn; uniform vec3 liHor; uniform vec3 liZen; uniform vec3 liEye[ 2 ]; uniform vec3 liGlow; uniform float liSkyI; uniform vec3 liSun; uniform vec3 liDir; uniform vec4 liG; uniform vec3 liGd; uniform vec3 liLand; uniform float liExp; uniform vec3 liHaze; uniform float liMir; uniform vec4 liRod; uniform float liLamps;
vec3 skyAt( vec3 d ) { float h = max( d.y, 0.0 ), s = max( dot( d, liDir ), 0.0 ); s *= s; s *= s; s *= s; float g = s * 0.6; s *= s; s *= s; s *= s; return mix( liZen * liEye[ 0 ], liHor * liEye[ 1 ], exp( -4.0 * h ) ) + liGlow * ( g + s * 2.0 ); }
vec3 skyLight( vec3 n ) {
  float y = n.y, A = ( ( ( ( ( -0.04015 * y + 0.00056 ) * y + 0.02146 ) * y - 0.00064 ) * y - 0.07127 ) * y + 0.05692 ) * y + 0.14791, t = dot( n, liGd ) + liG.z;
  return liSkyI * ( liHor * A + liZen * ( 0.5 + 0.5 * y - A ) + liGlow * ( liG.x * ( t + sqrt( t * t + liG.y ) ) ) ) + liLand * ( 0.5 - 0.5 * y ); }
// (the pictures' tone curve, Khronos's neutral one: straight, but for a toe that takes a little off every colour (what makes the road indigo) and a shoulder for the brightest)
vec3 liTone( vec3 c ) { c *= liExp; float x = min( c.r, min( c.g, c.b ) ); c -= x < 0.08 ? x - 6.25 * x * x : 0.04; float p = max( c.r, max( c.g, c.b ) ); if ( p < 0.76 ) return c;
  float n = 1.0 - 0.0576 / ( p - 0.52 ); return mix( vec3( n ), c * ( n / p ), 1.0 / ( 0.15 * ( p - n ) + 1.0 ) ); }
// (by moonlight colours fade, and pale things stand out less)
vec3 liDark( vec3 c ) { float y = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); return mix( c, y * liRod.rgb, liRod.w ) / ( 1.0 + 3.0 * liRod.w * y ); }`;

  // the material's part (leanShader). In the vertex shader: the face's own sky light, one for all of it, and its place in the
  // shadow maps moved one step of the map off the face, across and along, whatever the map's shape (no face shades itself)
  const VERT = SKY + '\nflat varying vec3 vNw; flat varying vec3 vSky; flat varying float vWin; uniform vec4 liF0; uniform vec4 liF3;';
  // (car: for its own faces, its map's too: its panels lie a little over one another)
  const VMAIN = car => `vNw = inverseTransformDirection( fN, viewMatrix ); vSky = skyLight( vNw ); vWin = ${car ? '' : 'spin > 0.46 && spin < 0.49 ? 4.0 : '}liLamps > 0.0 ? ${car ? 'spin > 0.04 && spin < 0.06 ? 2.0 : spin > 0.07 && spin < 0.09 ? 3.0 : 0.0' : 'spin > 0.05 && spin < 0.45 ? ( spin - 0.1 ) / 0.3 : 0.0'} : 0.0;   // (4: a lamp of the track's own, a tunnel's: it shines by day too)
#ifdef USE_INSTANCING
    if ( vWin > 0.0 && vWin < 1.0 ) vWin = fract( vWin + dot( instanceMatrix[ 3 ].xz, vec2( 0.000613, 0.000371 ) ) ) * 0.99 + 0.005;   // (a window: which are lit, another set at each building)
#endif
#ifdef USE_SHADOWMAP
    if ( liOn > 0.5 ) { vec3 fS = dot( vNw, sW ) < 0.0 ? -vNw : vNw;
      vDirectionalShadowCoord[ 0 ].xy += clamp( ( mat3( directionalShadowMatrix[ 0 ] ) * fS ).xy * liF0.xy, -1.0, 1.0 ) * liF0.zw;
      vDirectionalShadowCoord[ 3 ].xy += clamp( ( mat3( directionalShadowMatrix[ 3 ] ) * fS ).xy * liF3.xy, -1.0, 1.0 ) * liF3.zw;${car ? `
      vDirectionalShadowCoord[ 1 ].xyz += mat3( directionalShadowMatrix[ 1 ] ) * ( fS * 1.6 ); vDirectionalShadowCoord[ 2 ].xyz += mat3( directionalShadowMatrix[ 2 ] ) * ( fS * 1.6 );` : ''} }
#endif`;
  // In the pixel: matte land and walls. nl: the face's turn to the sun, lit: the shadow maps' answer, E: the sky's light on the
  // face. Besides the palette's colour times the light: what even a dull surface throws off at a glancing angle, the sun's (the
  // grass turned gold towards a low sun) and the sky's
  const MATTE = `
float p5( float x ) { float y = x * x; return y * y * x; }
vec3 liMatte( vec3 base, vec3 N, vec3 V, vec3 E, float nl, float lit ) {
  float nv = max( dot( N, V ), 0.01 ), k = 1.0 - nv, br = 0.0196 + 0.0685 * k * k * k * k; vec3 c = base * 0.95 * E;
  if ( nl > 0.0 ) { vec3 H = normalize( V + liDir ); float nh = dot( N, H ), d = 1.0 - 0.3439 * nh * nh, f = 0.04 + 0.96 * p5( 1.0 - dot( V, H ) );
    float s = 0.6561 / ( d * d ) * f * nl * 0.5 / ( nl * sqrt( 0.6561 + 0.3439 * nv * nv ) + nv * sqrt( 0.6561 + 0.3439 * nl * nl ) );
    c += liSun * lit * ( base * nl * ( 1.0 - f ) + s ) + liGlow * ( liSkyI * 0.104 * s * liG.w ); }
  return c + br * skyLight( normalize( mix( N, 2.0 * nv * N - V, 0.368 + 0.115 * nv ) ) ); }`;
  const FRAG = SKY + MATTE + `
flat varying vec3 vNw; flat varying vec3 vSky; flat varying float vWin; uniform mat4 liCar[ 2 ]; uniform vec4 liCarH[ 2 ];
vec3 liN; float liLean = 0.0;   // (which way the road or wall is turned here, for the light: the face's own way, but on a banked road the way it leans as a whole, and by how much: hires-material.js)
uniform vec4 liHead; uniform mat4 liHeadL; uniform mat4 liHeadM; uniform sampler2DShadow tHead; uniform vec4 liLamp[ 4 ]; uniform vec4 liLampD[ 4 ]; uniform float liPx; uniform vec4 liShT; uniform sampler2DShadow tThin; uniform float liThin;
// (a car's own dark on what is under and round it: how much of the sky its body hides, by formula from its box; without it a low sun leaves it floating)
float liUnder( vec3 p ) { float a = 1.0;
  for ( int i = 0; i < 2; i ++ ) if ( liCarH[ i ].w > 0.5 ) { vec3 q = ( liCar[ i ] * vec4( p, 1.0 ) ).xyz; if ( dot( q, q ) < 40000.0 ) {
    vec2 e = abs( q.xz ) - liCarH[ i ].xy; float s = length( max( e, 0.0 ) ) + min( max( e.x, e.y ), 0.0 ), w = s < 0.0 ? 9.0 : liCarH[ i ].z;
    a *= 1.0 - ( 0.5 - 0.5 * s / sqrt( s * s + w * w ) ) * 0.9 * ( 1.0 - smoothstep( 6.0, 90.0, abs( q.y ) ) ); } }
  return a; }
vec3 liInside( vec3 N ) { vec3 e = liHor * 0.5 + liZen + 0.8; return e / max( e.r, max( e.g, e.b ) ) * ( 0.44 + 0.17 * N.y + 0.09 * N.x + 0.04 * N.z ); }
// After sunset: the lamps' light, over the moon's. The headlights: one wide fan, flat across its middle and soft at every edge, as
// the car has it now; what stands in its way from their own small depth picture (the one read). (8 off the road: at a banked road's folds and joints the road stood in its own light, a dotted dark line across the beam.) Lamps before the nearest lit
// windows, by formula, only on their own side of the wall. Then the windows, the cars' own lamps, and a tunnel's, the same all along, a tone for each face (rf: how much of it)
vec3 liNight( vec3 col, vec3 base, vec3 p, float rf ) {
  vec3 c = vec3( 0.0 ), N = liN; col = liDark( col ); float hold = 1.0 / ( 1.0 + 5.0 * dot( col, vec3( 0.3, 0.6, 0.1 ) ) ), y = dot( base, vec3( 0.3, 0.6, 0.1 ) ); base = mix( base, vec3( y ), 0.5 ) / ( 1.0 + 1.5 * y );   // (softer than by day: a lamp on grass is no green lamp; and held down on what the moon has made pale already)
  if ( rf > 0.0 ) c += rf * vec3( 1.0, 0.87, 0.66 ) * ( 0.72 + 0.22 * N.y + 0.08 * N.x );
  if ( liHead.w > 0.0 ) { vec3 q = ( liHeadL * vec4( p, 1.0 ) ).xyz; float z = - q.z;
    if ( z > 10.0 && z < 3600.0 ) { float s = q.x / z; s *= s * 6.0; vec3 l = liHead.xyz - p; float n = dot( N, l ) / length( l ), z9 = z / 1100.0; if ( liLean > 0.0 ) n = max( n, 0.1 );   // (a banked road: what of it the lamps reach their depth picture knows. By the way it leans as a whole, without its climb, its first piece was turned from them, and dark)
     
      float b = 1.0 / ( 1.0 + s * s ) * smoothstep( 0.6, 0.0, q.y / z ) * smoothstep( 20.0, mix( 90.0, 380.0, smoothstep( 0.3, 0.8, N.y ) ), z ) / ( 1.0 + z9 * z9 ) * ( 1.0 - smoothstep( 1800.0, 3600.0, z ) ) * smoothstep( 0.0, 0.02, n ) * ( 0.6 + 0.4 * n );
      if ( b > 0.004 ) { vec4 h = liHeadM * vec4( p + N * ( 8.0 + 0.0025 * z ), 1.0 ); h.xyz = h.xyz / h.w * 0.5 + 0.5; c += vec3( 1.8, 1.5, 1.06 ) * ( b * hold * liHead.w * smoothstep( 0.3, 0.7, textureLod( tHead, vec3( h.xy, min( h.z, 1.0 ) ), 0.0 ) ) ); } } }
  for ( int i = 0; i < 4; i ++ ) if ( liLamp[ i ].w > 0.0 ) { vec3 l = liLamp[ i ].xyz - p; float d2 = dot( l, l ); if ( d2 < 640000.0 ) { float d = sqrt( d2 );
    c += vec3( 1.0, 0.68, 0.34 ) * ( liLamp[ i ].w * smoothstep( -4.0, 60.0, dot( p, liLampD[ i ].xyz ) - liLampD[ i ].w ) * ( 0.3 + 0.7 * max( dot( N, l ) / d, 0.0 ) ) / ( 1.0 + d2 / 26000.0 ) * ( 1.0 - smoothstep( 300.0, 800.0, d ) ) ); } }
  col += base * c * liLamps;
  if ( vWin > 3.5 ) col += vec3( 0.5, 0.45, 0.33 );
  else if ( vWin > 1.5 ) col += liLamps * ( vWin > 2.5 ? vec3( 1.0, 0.9, 0.66 ) : vec3( 0.75, 0.012, 0.004 ) ) * 0.5;
  else if ( vWin > 0.0 ) { float o = fract( vWin * 7.0 ); col = vWin < 0.62 ? vec3( 1.0, 0.6 + 0.12 * o, 0.2 + 0.2 * o ) * ( 0.26 + 0.12 * o ) * liLamps : col * 0.3; }
  return col; }`;
  // a car: its paint matte below, the sky, the land (greyed: full green on red paint read as brown and olive) and the sun in its lacquer; its windows darker and more of a mirror; tyres dull
  const CAR = `{
      vec3 N = normalize( inverseTransformDirection( cN, viewMatrix ) ), V = ( cameraPosition - vWPos ) / dist; float nv = dot( N, V ); if ( nv < 0.0 ) { N -= 2.0 * nv * V; nv = 0.02; } nv = clamp( nv, 0.02, 1.0 );
      float nl = max( dot( N, liDir ), 0.0 ); vec3 L = liSun * nl * lit + skyLight( N );
      if ( vSpin > 0.5 && vSpin < 2.5 ) col = base * L;
      else {
        bool glass = vSpin > 0.1 && vSpin < 0.5 && max( base.r, max( base.g, base.b ) ) - min( base.r, min( base.g, base.b ) ) < 0.02 && dot( base, vec3( 0.3, 0.59, 0.11 ) ) < 0.12;
        vec3 R = reflect( -V, N ), f0 = glass ? vec3( 0.08 ) : mix( vec3( 0.04 ), base, 0.15 ), f = f0 + ( max( vec3( 0.82 ), f0 ) - f0 ) * p5( 1.0 - nv );
        vec3 H = normalize( V + liDir ); float nh = max( dot( N, H ), 0.0 ), d = 1.0 - 0.99 * nh * nh;
        col = base * ( glass ? 0.5 : 0.85 ) * L + f * mix( mix( vec3( dot( liLand, vec3( 0.3, 0.59, 0.11 ) ) ), liLand, 0.25 ), skyAt( vec3( R.x, max( R.y, 0.0 ), R.z ) ) * liMir, smoothstep( -0.15, 0.1, R.y ) ) + ( nl > 0.0 ? liSun * f0 * lit * min( 0.01 / ( d * d ) * 0.25 * nl / max( nl, 0.2 ), 25.0 ) : vec3( 0.0 ) );
      } }`;
  // the water: its own colour, matte, and over it, by the angle, the sky by formula at every pixel (sharp, however coarse the mirror
  // picture), the sun's glint, and from the mirror picture (half size) only what stands in front of the sky; its colours are finished
  // ones: taken back through the tone curve's toe, so one curve serves all
  const WATER = `{
      vec3 V = ( cameraPosition - vWPos ) / dist, R = normalize( vec3( -V.x + watN.x, V.y, -V.z + watN.y ) ), f = mix( vec3( 0.04 ), watC, 0.3 ), f0 = f; float up = clamp( V.y, 0.001, 1.0 ), fl = 0.035 * exp( -up * 9.0 ); f += ( 1.0 - f ) * p5( 1.0 - up - fl );   // (fl: its finest ripple at a flat look, the slopes facing here count for more)
      vec3 H = normalize( normalize( R + V ) + 0.0001 * V ), mi = skyAt( R + vec3( 0.0, 4.0 * fl, 0.0 ) ) * liMir; float nh = dot( normalize( V + liDir ), H ), d = 1.0 - 0.9996 * nh * nh; mi += liSun * lit * min( 0.0001 / ( d * d * max( V.y, 0.03 ) ), 60.0 ); vec4 m = watUv.x < -8.0 ? vec4( 0.0 ) : textureLod( tRefl, watUv, 0.0 );   // (no mirror picture here, or none at all: the sky alone)
      if ( m.a > 0.004 ) { vec3 o = sRGBToLinear( vec4( min( m.rgb / m.a, 1.0 ), 1.0 ) ).rgb; float x = min( o.r, min( o.g, o.b ) ); o += x < 0.04 ? sqrt( x * 0.16 ) - x : 0.04; mi = mix( mi, o / liExp, m.a ); }
      col = watC * ( 0.7 * min( 1.0, 1.3 * liMir / liSkyI ) ) * ( 1.0 - f0 ) * ( 1.0 - 0.1 * ( 1.0 - up ) ) * ( liSun * max( vFace.x, 0.0 ) * lit + vSky ) + f * mi;
    }`;
  // the clouds' three tones, by the hour: the sides the sun is on, the sides it is not, and their feet; each flat, lit as the sky lights it
  const CLOUD = ` vec3 cn = normalize( mat3( instanceMatrix ) * fnn ); float cs = dot( cn, liDir ); vW = w.xyz;
  vec3 cm = mix( liZen, liHor, 0.55 ) * 0.6; vC = tone > 1.5 ? 0.6 * cm + 0.05 * liSun : cs > 0.08 ? 0.85 * ( liSun * 0.8 + skyLight( normalize( liDir + vec3( 0.0, 0.5, 0.0 ) ) ) ) : 0.7 * cm + 0.14 * liSun;`;
  // A shadow map's answer, sharp up close and one pixel soft at its edge where the map is finer than the picture (its step t: against
  // the pixel's size there, liPx). And how much of the far map gives way to its copy without the thin things (th): bridge pillars, rails and
  // posts far off at a flat look throw shadows thinner than a pixel of the ground, which came and went as rows of dashes
  const SHADE = car => `
      float kF = 0.08, kN = 0.08, kC = 0.08, th = 0.0; if ( liOn > 0.5 ) { float px = 0.5 * dist * liPx; kF = clamp( px / liShT.x, 0.08, 0.5 ); kN = clamp( px / liShT.y, 0.08, 0.5 ); kC = clamp( px * 5.0, 0.08, 0.5 );${car ? '' : `
        th = liThin * smoothstep( liShT.z, liShT.w, 2.0 * px * dist / max( abs( dot( vNw, cameraPosition - vWPos ) ), 0.02 * dist ) );`} }`;
  // inside a tunnel: a little light of its own all along, a tone for each face, so road, walls and roof stand apart; as cool or as warm as the hour
  const ROOF = '( 0.42 * skyLight( vec3( 0.0, 1.0, 0.0 ) ) + 0.1 * liSun + ( liLamps > 0.0 ? 0.0 : 1.0 ) * liInside( vNw ) )';
  const HAZE = 'if ( dist > liHaze.x ) { vec3 d = ( vWPos - cameraPosition ) / dist; col = mix( col, skyAt( normalize( vec3( d.x, max( d.y, 0.0 ), d.z ) ) ), liHaze.z * smoothstep( liHaze.x, liHaze.y, dist ) ); }';

  // the far mountains: lit as slopes facing here would be, the sky's own colour over them (the picture's leftover specks of its own blue
  // sky greyed; a little less green under a low sun, as the land is); at their feet they run into the land as it looks that far off
  const HILLS = `  if ( liOn > 0.5 ) {
    vec3 d = normalize( vDir ), n = normalize( vec3( -d.x, 0.8, -d.z ) ), c = sRGBToLinear( vec4( mix( t.rgb, vec3( dot( t.rgb, vec3( 0.3, 0.59, 0.11 ) ) * 0.8 ), smoothstep( 0.1, 0.35, t.b - t.r ) ), 1.0 ) ).rgb;
    c = mix( c, vec3( dot( c, vec3( 0.4, 0.5, 0.1 ) ) ), 0.35 - 0.35 * smoothstep( 0.1, 0.4, liDir.y ) ) * ( liSun * max( dot( n, liDir ), 0.0 ) + skyLight( n ) ); if ( liLamps > 0.0 ) c = liDark( c );
    vec3 up = vec3( 0.0, 1.0, 0.0 ), f = mix( liMatte( liGround, up, normalize( vec3( -d.x, 0.0, -d.z ) ), skyLight( up ), liDir.y, 1.0 ), skyAt( normalize( vec3( d.x, 0.0, d.z ) ) ), liHaze.z ); if ( liLamps > 0.0 ) f = liDark( f );
    float q = 1.0 - smoothstep( 0.0, 0.5, vUv.y ); gl_FragColor = LinearTosRGB( vec4( liTone( mix( mix( c, skyAt( d ), ( liRod.w > 0.0 ? 0.35 : 0.1 ) + 0.1 * q ), f, q * q ) ), 1.0 ) ); gl_FragColor.a = a; return; }
`;

  // ---- the hour ----
  const LI = { U, SKY, MATTE, SHADE, ROOF, HILLS, VERT, VMAIN, FRAG, CAR, WATER, HAZE, CLOUD, HOURS, moon: MOONS, skyAt, skyLight, name: 'original', on: false, made: 0, writes: 0, P: null, dir: U.liDir.value };
  // Who writes a shader by it: fn(LI), or fn(null) for the original's light, at once and again each time the one gives way to the other
  // (between two hours nothing is written: they differ by the uniforms only). of: its material, forgotten when that is thrown away
  // (made: counted up by the weather as it adds to the texts, hires-weather.js: then written anew too. writes: how often they were)
  const users = new Set(), write = l => { LI.writes++; LI.madeAt = LI.made; for (const f of users) f(l); };
  LI.use = (fn, of) => { users.add(fn); if (of) of.addEventListener('dispose', () => users.delete(fn)); fn(LI.P ? LI : null); };
  // the hour wanted: the address's, whatever is chosen; else the menu's choice
  LI.asked = ASKED || null; LI.want = FX => ASKED || (HOURS[FX.hour] ? FX.hour : 'original');
  // (o: any of the hour's values otherwise, for trying them)
  LI.set = (name, o) => {
    const was = !!LI.P; if (!HOURS[name]) { LI.P = null; LI.name = 'original'; LI.on = false; U.liOn.value = 0; if (LI.starM) LI.starM.visible = false; if (was) write(null); return; }
    const P = LI.P = Object.assign({}, HOURS[name], o), e = P.el * Math.PI / 180, a = P.az * Math.PI / 180; LI.name = name;
    U.liDir.value.set(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
    for (const [k, v] of [['liHor', 'hor'], ['liZen', 'zen'], ['liGlow', 'glow']]) U[k].value.set(...P[v]);
    for (const i of [0, 1]) U.liEye.value[i].set(...(P.eye ? P.eye[i] : [1, 1, 1]));
    const k = P.moon ? MOON[LI.moon - 1] : 1, ks = Math.pow(k, 0.35); for (const u of [U.liHor, U.liZen, U.liGlow]) u.value.multiplyScalar(ks);   // (a stronger moon: the land by all of it, the sky by less)
    const ho = P.halo || 1; U.liGlow.value.multiplyScalar(ho);
    U.liSun.value.set(...P.sunC).multiplyScalar(P.sun * k / Math.PI); U.liSkyI.value = P.sky * k / ks; U.liMir.value = P.mir == null ? P.sky : P.mir; U.liLamps.value = P.lamps || 0; U.liRod.value.set(...(P.rod || [1, 1, 1, 0])); U.liExp.value = P.exp; U.liHaze.value.set(4000, 34000, P.haze);
    const q = clamp(P.el, GLOW[0][0], GLOW[GLOW.length - 1][0]), i = Math.min(GLOW.length - 2, GLOW.findIndex((g, i) => i === GLOW.length - 1 || q <= GLOW[i + 1][0])), w = (q - GLOW[i][0]) / (GLOW[i + 1][0] - GLOW[i][0]), g = GLOW[i].map((x, k) => x + (GLOW[i + 1][k] - x) * w);
    U.liG.value.set(g[1] / 2 / ho, g[3] * g[3], g[4], 1 / ho); U.liGd.value.set(Math.cos(g[2]) * Math.cos(a), Math.sin(g[2]), Math.cos(g[2]) * Math.sin(a));
    LI.land(LI.ground || new T.Color(0.018, 0.142, 0.015)); LI.ver = (LI.ver || 0) + 1; if (!was || LI.madeAt !== LI.made) write(LI);
  };
  // (the land's own light, on what looks down at it: its colour lit by the sun and the sky)
  LI.land = c => { LI.ground = c.clone(); U.liGround.value.set(c.r, c.g, c.b); U.liLand.value.set(0, 0, 0); const E = skyLight(new T.Vector3(0, 1, 0)).addScaledVector(U.liSun.value, U.liDir.value.y); U.liLand.value.set(c.r * E.x, c.g * E.y, c.b * E.z); };
  LI.frame = (view, race) => { slots(view.r); if (!race && LI.starM) LI.starM.visible = false; LI.on = !!race; U.liOn.value = race ? 1 : 0; if (race && !LI.ground.equals(view.groundMat.color)) LI.land(view.groundMat.color); };

  // ---- after sunset ----
  // which faces of a piece are windows, by the game's own materials (42 its glass, and the office's black panes, 0: large and
  // upright; small black faces are letters and rails): a number each, from 0.1 to 0.4, for which are lit (kept where a wheel's turn is, 'spin': the shader has no room for another). And a car's lamps, 121 and 122 before, 45 and 125 behind
  // (the detailed models' own, hires-detail.js: win, a window whatever its colour; glow, a lamp, always lit)
  LI.win = p => { if (p.glow) return 0.475; if (!p.win && p.mat !== 42 && p.mat !== 0 || !p.f3 || p.tri.length < 9) return 0; const t = p.tri, v = i => new T.Vector3(t[i], t[i + 1], t[i + 2]), a = v(0), n = v(3).sub(a).cross(v(6).sub(a)), A = n.length() / 2; return A > (p.mat || p.win ? 200 : 1000) && Math.abs(n.y) < 0.6 * A ? 0.1 + 0.3 * (0.01 + p.idx * 0.618034 % 1 * 0.98) : 0; };
  LI.carLamp = m => m === 121 || m === 122 ? 0.08 : m === 45 || m === 125 ? 0.05 : 0;
  // a lamp before each lit side of a building: the middle of its windows, no higher than a man reaches with a ladder
  const glass = w => w > 0.05 && w < 0.45;
  function findLamps(view) {
    const out = [], a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), M = new T.Matrix4();
    for (const im of view.statics.children) {
      const g = im.geometry, W = g.attributes.spin, p = g.attributes.position, sides = new Map(); if (!W || !im.userData.inst) continue;
      let any = false; for (let i = 0; i < W.count; i += 3) if (glass(W.array[i])) { any = true; break; } if (!any) continue;
      for (let i = 0; i < W.count; i += 3) { if (!glass(W.array[i])) continue;
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); const mx = (a.x + b.x + c.x) / 3, my = (a.y + b.y + c.y) / 3, mz = (a.z + b.z + c.z) / 3;
        b.sub(a); c.sub(a); b.cross(c); const A = b.length() / 2; b.normalize().negate(); const k = Math.round(b.x) + ':' + Math.round(b.z), s = sides.get(k) || [0, 0, 0, 0, b.x, b.z];   // (out of the wall: the game winds its faces the other way)
        s[0] += mx * A; s[1] += Math.min(my, 130) * A; s[2] += mz * A; s[3] += A; sides.set(k, s); }
      for (const s of sides.values()) for (const [x, y, z, r] of im.userData.inst) {   // (inst: the game's own list of them, though one is hidden while the game draws it)
        M.makeRotationY(r).setPosition(x, y, z); a.set(s[0] / s[3], s[1] / s[3], s[2] / s[3]).applyMatrix4(M); b.set(s[4], 0, s[5]).normalize().transformDirection(M);
        out.push({ p: new T.Vector4(a.x + b.x * 90, a.y + 20, a.z + b.z * 90, 0), d: new T.Vector4(b.x, 0, b.z, a.dot(b)), k: Math.min(1, 0.5 + s[3] / 40000) }); } }
    return out;
  }
  // the four nearest shown, each fading as a fifth comes as near
  function lamps(view, fwd) {
    if (LI.lampAt !== view.wkey) { LI.lampAt = view.wkey; LI.lampL = findLamps(view); }
    const x = view.camPos.x + fwd.x * 700, z = view.camPos.z + fwd.z * 700, L = LI.lampL; for (const l of L) l.r = Math.hypot(l.p.x - x, l.p.z - z);
    L.sort((a, b) => a.r - b.r); const far = L[4] ? L[4].r : 1e9;
    for (let i = 0; i < 4; i++) { const l = L[i], q = U.liLamp.value[i]; if (!l) { q.w = 0; continue; } q.copy(l.p); q.w = l.k * clamp((far - l.r) / 300, 0, 1) * clamp((16000 - l.r) / 3000, 0, 1); U.liLampD.value[i].copy(l.d); }
  }
  // The headlights: where they are now (the car as it is drawn between the game's frames, or the camera sitting in it), and now and
  // then (every second picture or so, hires-view.js) what stands before them, as depths alone, compared by the graphics
  // chip as the shadow maps are; it keeps the matrix it was drawn with
  function headMap(r) {
    const t = new T.WebGLRenderTarget(1024, 512, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }), gl = r.getContext(), d = t.depthTexture = new T.DepthTexture(1024, 512, T.UnsignedIntType, undefined, undefined, undefined, T.LinearFilter, T.LinearFilter), was = r.getRenderTarget();
    r.setRenderTarget(t); r.clear(); r.state.bindTexture(gl.TEXTURE_2D, r.properties.get(d).__webglTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    r.state.unbindTexture(); r.setRenderTarget(was); return t;
  }
  const hCam = new T.PerspectiveCamera(56, 2, 20, 3600), hMat = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  function heads(view, p, d, u, draw) {
    const r = view.r, sc = view.scene; hCam.position.copy(p); hCam.up.copy(u); hCam.lookAt(p.x + d.x, p.y + d.y, p.z + d.z); hCam.updateMatrixWorld(); hCam.matrixWorldInverse.copy(hCam.matrixWorld).invert();
    U.liHead.value.set(p.x, p.y, p.z, 1); U.liHeadL.value.copy(hCam.matrixWorldInverse); if (!draw && LI.headN) return;
    U.liHeadM.value.multiplyMatrices(hCam.projectionMatrix, hCam.matrixWorldInverse); LI.headN = (LI.headN || 0) + 1;
    const flat = view.statics.children.filter(m => m.visible && (m.geometry.userData.flat || m.geometry.userData.fence)), prev = r.getRenderTarget(), sm = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate, ac = r.autoClear;
    // (a scene of its own, the track and its pieces alone: with the view's own, its lights put out for it and lit again, every material's shader was looked up anew each time)
    const hs = view.headScene || (view.headScene = Object.create(sc, { children: { value: [view.statics, view.dyn.mesh] }, overrideMaterial: { value: hMat }, autoUpdate: { value: false } })); sc.updateMatrixWorld();
    view.matTD.visible = false; for (const m of flat) m.visible = false;   // (what lies flat on the land stands in no lamp's way, nor does the netting at the map's edge; and a road's large face reaching back past the lamp could come out as if close before it, a dark wedge in the beam)
    r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false; r.autoClear = true; r.setRenderTarget(LI.headRT); view.ready('heads', hs, hCam, [view.statics.children[0], view.dyn.mesh].map(o => [o, hMat])); r.render(hs, hCam);
    r.setRenderTarget(prev); r.shadowMap.autoUpdate = sm; r.shadowMap.needsUpdate = nu; r.autoClear = ac; view.matTD.visible = true; for (const m of flat) m.visible = true;
  }
  // (M: the player's car, where it is drawn; none: seen from inside. fwd: the way the camera looks. draw: their depth picture anew in this picture)
  LI.lights = (view, M, inCar, fwd, draw) => {
    U.liPx.value = 2 / (view.cam.projectionMatrix.elements[5] * view.r.getDrawingBufferSize(SZ).y);
    U.liHead.value.w = 0; if (!LI.on || !LI.P.lamps) return;
    lamps(view, fwd);
    const p = new T.Vector3(), d = new T.Vector3(), u = new T.Vector3();
    if (M) { d.set(-M[2], -M[6], -M[10]).normalize(); u.set(M[1], M[5], M[9]).normalize(); p.set(M[3], M[7], M[11]).addScaledVector(d, 46).addScaledVector(u, 20); }
    else if (inCar) { const e = view.cam.matrixWorld.elements; d.set(-e[8], -e[9], -e[10]).normalize(); u.set(e[4], e[5], e[6]).normalize(); p.copy(view.camPos).addScaledVector(d, 8).addScaledVector(u, -8); } else return;
    heads(view, p, d, u, draw);
  };
  // The far shadow map's second copy, without the thin things, made once with it: each step's height off the flat ground along the sun's
  // way (so the ground is nothing, whatever the sun's angle), at a quarter of the size the least of five steps each way, then the most
  // of seven: what is narrower than some 100 units is gone, the rest back in its place; and in the copy, half the far map's size,
  // no step stands higher than that. Four small passes and the copy's; the pictures between are let go
  const depths = (r, w, h, cmp) => {
    const gl = r.getContext(), P = r.properties, was = r.getRenderTarget(), f = cmp ? T.LinearFilter : T.NearestFilter, d = new T.DepthTexture(w, h, cmp ? T.UnsignedShortType : T.FloatType, undefined, undefined, undefined, f, f), t = new T.WebGLRenderTarget(w, h, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    d.needsUpdate = true; r.initTexture(d); const fb = P.get(t).__webglFramebuffer = gl.createFramebuffer(); r.setRenderTarget(t);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, P.get(d).__webglTexture, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    if (cmp) { r.state.bindTexture(gl.TEXTURE_2D, P.get(d).__webglTexture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); r.state.unbindTexture(); }
    r.setRenderTarget(was); return { t, d, w, h, free() { gl.deleteFramebuffer(fb); P.remove(t); d.dispose(); } };
  };
  const SZ = new T.Vector2(); let thin = null, none = null, tq = null;
  // (both shadow slots always filled, whatever is on screen: the chip refuses every draw of a shader that names an empty one. The track's
  // screen after a race showed no track and no land)
  const slots = r => { if (!none) none = depths(r, 1, 1, true); if (!U.tThin.value) U.tThin.value = none.d; if (!LI.headRT) { LI.headRT = headMap(r); U.tHead.value = LI.headRT.depthTexture; } };
  LI.blank = r => { if (LI.P) slots(r); else if (!none) none = depths(r, 1, 1, true); return none; };   // (something for a shadow map's slot before there is one, and to draw one into: hires-view.js first)
  function quad() {
    if (tq) return; const m = tq = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: true, depthWrite: true, depthFunc: T.AlwaysDepth, extensions: { fragDepth: true }, uniforms: { a: { value: null }, b: { value: null }, pl: V(), st: { value: new T.Vector3() } },
      vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `precision highp sampler2D; varying vec2 q; uniform sampler2D a; uniform sampler2D b; uniform vec3 pl; uniform vec3 st;
float e( vec2 p ) { return pl.x + pl.y * p.x + pl.z * p.y - texture2D( a, p ).r; }
void main() { float v;
  if ( st.z < 0.5 ) v = clamp( e( q ), 0.0, 1.0 );
  else if ( st.z < 1.5 ) { v = 1.0; for ( int i = -2; i <= 2; i ++ ) v = min( v, texture2D( a, q + st.xy * float( i ) ).r ); }
  else if ( st.z < 2.5 ) { v = 0.0; for ( int i = -3; i <= 3; i ++ ) v = max( v, texture2D( a, q + st.xy * float( i ) ).r ); }
  else { vec2 o = st.xy * 0.5; v = min( min( e( q + o ), e( q - o ) ), min( e( q + vec2( o.x, -o.y ) ), e( q + vec2( -o.x, o.y ) ) ) ); v = pl.x + pl.y * q.x + pl.z * q.y - min( v, texture2D( b, q ).r ) + ( abs( pl.y ) + abs( pl.z ) ) * st.x * 2.0; }
  gl_FragDepthEXT = clamp( v, 0.0, 1.0 ); gl_FragColor = vec4( 1.0 ); }` })); m.frustumCulled = false; tq.sc = new T.Scene(); tq.sc.userData.part = 'shadows, thin things taken out'; tq.sc.add(m); tq.cam = new T.Camera();
  }
  // (the graphics chip lost and given back: these went with it, slots() makes them again)
  LI.lost = () => { thin = none = LI.headRT = null; U.tThin.value = U.tHead.value = null; LI.headN = 0; U.liThin.value = 0; };
  LI.thinFree = () => { if (thin) { thin.free(); thin = null; U.tThin.value = none.d; } U.liThin.value = 0; };
  LI.thin = view => {
    const r = view.r, gl = r.getContext(), sh = view.sun.shadow, n = sh.map ? sh.mapSize.x : 0, half = n >> 1, src = n && sh.map.texture;
    if (!n) return;
    quad();
    if (!thin || thin.w !== half) { if (thin) thin.free(); thin = depths(r, half, half, true); U.tThin.value = thin.d; }
    const u = tq.material.uniforms, M = sh.matrix.elements, D = M[0] * M[9] - M[8] * M[1], q = n >> 2, A = depths(r, q, q), B = depths(r, q, q), was = r.getRenderTarget(), ac = r.autoClear, tx = r.properties.get(src).__webglTexture;
    // (the ground's depth over the map: solved from where the world's y = 0 falls in it)
    { const py = (M[2] * M[9] - M[10] * M[1]) / D, pz = (M[0] * M[10] - M[8] * M[2]) / D; u.pl.value.set(M[14] - py * M[12] - pz * M[13], py, pz); }
    const filt = (cmp, f) => { r.state.bindTexture(gl.TEXTURE_2D, tx); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, cmp); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); r.state.unbindTexture(); };
    const pass = (to, a, b, x, y, k) => { u.a.value = a; u.b.value = b; u.st.value.set(x, y, k); r.setRenderTarget(to.t); r.render(tq.sc, tq.cam); }, sa = r.shadowMap.autoUpdate, sn = r.shadowMap.needsUpdate;
    r.autoClear = false; r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false; filt(gl.NONE, gl.NEAREST);
    pass(A, src, B.d, 0, 0, 0); pass(B, A.d, src, 1 / q, 0, 1); pass(A, B.d, src, 0, 1 / q, 1); pass(B, A.d, src, 1 / q, 0, 2); pass(A, B.d, src, 0, 1 / q, 2);
    pass(thin, src, A.d, 1 / n, 1 / n, 3);
    filt(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR); u.a.value = u.b.value = null; r.setRenderTarget(was); r.autoClear = ac; r.shadowMap.autoUpdate = sa; r.shadowMap.needsUpdate = sn; A.free(); B.free(); U.liThin.value = 1;
  };
  // The stars, each a small soft dot, some nine hundred, a shape of their own behind the mountains, so no pixel of the sky works out more. (Neither sun nor moon is seen, only their light)
  LI.stars = view => {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, N = 900, pos = [], c = [], g = new T.BufferGeometry(), k = new T.Color();
    for (let i = 0; i < N; i++) { const y = 0.03 + 0.97 * rnd(), a = rnd() * 6.28318, h = Math.sqrt(1 - y * y), m = Math.pow(rnd(), 4), t = rnd();
      pos.push(h * Math.cos(a) * 1e5, y * 1e5, h * Math.sin(a) * 1e5); k.setRGB(t < 0.2 ? 1 : 0.8, 0.88, t < 0.2 ? 0.75 : 1); c.push(k.r, k.g, k.b, (0.32 + 0.68 * m) * Math.min(1, 0.2 + y * 3)); }
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('c', new T.Float32BufferAttribute(c, 4));
    const add = { transparent: true, depthTest: false, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };
    const pts = LI.starM = new T.Points(g, new T.ShaderMaterial(Object.assign({ uniforms: { k: { value: 1 }, px: { value: 1 } }, vertexShader: 'attribute vec4 c; uniform float px; varying vec3 vC; void main() { float s = ( 2.0 + 3.0 * c.a ) * px, w = max( s, 2.4 ); vC = c.rgb * c.a * s * s / ( w * w ); gl_PointSize = w; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform float k; varying vec3 vC; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float a = max( 0.0, 1.0 - dot( q, q ) ); gl_FragColor = vec4( vC * ( a * a * 1.5 * k ), 0.0 ); }' }, add)));
    pts.renderOrder = 0.4; pts.frustumCulled = pts.visible = false; view.domeScene.add(pts);
  };
  LI.sky = view => { const P = LI.P, on = LI.on && view.dome.visible; if (!LI.starM) LI.stars(view);
    LI.starM.visible = !!(on && P.stars);
    if (LI.starM.visible) { const u = LI.starM.material.uniforms; u.k.value = P.stars; u.px.value = view.r.getDrawingBufferSize(new T.Vector2()).y / 900; LI.starM.position.copy(view.dome.position); } };
  // (made and compiled ahead, one piece at a time, while the menus are up: hires-surprise.js)
  LI.parts = view => [() => { if (!LI.starM) LI.stars(view); }, quad];
  LI.scenes = r => [[tq.sc, tq.cam, LI.blank(r).t]];   // (true: drawn into a picture of its own, not on the screen: another shader to the renderer)
  LI.heads = hMat;
  root.StuntsLight = LI;
})(typeof window !== 'undefined' ? window : globalThis);
