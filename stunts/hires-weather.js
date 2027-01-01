// Weather for the HD view, a second choice beside the hour (?weather=cloudy|rain|fog|snow|storm; without ?hour: by day). It stands
// on the light by the hour (hires-light.js): a weather is another set of the hour's own colours (a pale even sky, a weak sun),
// plus a few sums in the same shaders: wet roads, snow on what looks up, fog lying on the land. One text serves every weather and
// all of it hangs on uniforms, so a change of weather recompiles nothing. What falls is one instanced draw, worked out where it is
// drawn. LOOKS ONLY: the car is the original's, and drives on a wet or snowed road as it does on a dry one.
// With Clear only the roads' faint mirror is left of it. Its words are added to the light's texts (into, below) once, as the page loads, and
// whoever writes a shader by them writes it with them (StuntsLight.use). With the game's own light (hour 'original') a weather brings midday's (hires-view.js, setHour)
'use strict';
(function (root) {
  const T = root.THREE, LI = root.StuntsLight, NO3D = /[?&]noclouds3d\b/.test(root.location ? root.location.search : ''), ASKED = (/[?&]weather=(clear|cloudy|rain|fog|snow|storm)\b/.exec(root.location ? root.location.search : '') || [])[1];
  if (!T || !LI) return;
  // By weather, by hour: what differs from the clear hour's colours (hires-light.js, HOURS). An hour not listed here (dusk, night)
  // is worked out from its own clear sky: see other. k: how fast the horizon's colour gives way overhead (the clear sky's: 4)
  // wet: the roads' mirror; fall: 1 rain, 2 snow; wind: how it slants; fog: thickness, the height it thins out by, where it begins,
  // the most of it (never all: the road ahead stays in sight); cloud: how light their sunny sides, shaded sides and feet are, and
  // how much of the sky's colour lies over them (low: how much of the horizon's is in their feet); deck: more clouds, how large, high and flat; far: the sky's colour over the mountains
  // (sheen: how much a dry road mirrors all the same, as weRef and weDim below; a wet one's numbers: WETS)
  const WETS = [0.13, 0.8, 0.62, 3, 0.4], DRY = [0.012, 0.17, 0.125, 3, 0.055];
  const WX = {
    clear: {},
    cloudy: { late: [3.25, 8.2], grey: 0.6, deck: [1, 8200, 6000, 0.34], cloud: [1.15, 1.25, 1.3, 0.12], far: 0.18,
      day: { hor: [0.4, 0.46, 0.55], zen: [0.19, 0.235, 0.33], glow: [0.12, 0.12, 0.11], sun: 0.6, sky: 1.3, haze: 0.2 },
      sunset: { hor: [0.56, 0.33, 0.32], zen: [0.17, 0.14, 0.26], glow: [0.4, 0.16, 0.08], sun: 1.3, sky: 1.8, mir: 1.3, haze: 0.18 } },
    rain: { veil: 1, late: [2.6, 14], grey: 0.7, wet: 1, fall: 1, wind: 0.12, deck: [1, 8200, 5400, 0.34], cloud: [1, 1, 1.05, 0.25], far: 0.4, fog: [0.00003, 900, 1500, 0.75],
      day: { hor: [0.3, 0.355, 0.42], zen: [0.125, 0.16, 0.225], glow: [0.05, 0.05, 0.05], sun: 0.2, sky: 1.55, mir: 1.4, haze: 0.2 },
      sunset: { hor: [0.44, 0.26, 0.29], zen: [0.12, 0.105, 0.21], glow: [0.25, 0.1, 0.06], sun: 0.55, sky: 1.95, mir: 1.45, haze: 0.2 } },
    fog: { veil: 1, late: [3.45, 9.9], grey: 0.6, deck: null, cloud: [1, 1, 1, 0.75], far: 0.55, fog: [0.00026, 420, 150, 0.92], k: 3,
      day: { hor: [0.46, 0.51, 0.57], zen: [0.2, 0.29, 0.46], glow: [0.3, 0.28, 0.24], sun: 1.1, sky: 0.95, haze: 0.2 },
      sunset: { hor: [0.68, 0.4, 0.3], zen: [0.18, 0.17, 0.36], glow: [0.6, 0.3, 0.12], sun: 2.1, sky: 1.58, mir: 1.25, haze: 0.2 } },
    snow: { late: [2.5, 2.75], grey: 0.5, snow: 1, fall: 2, wind: 0.25, deck: [0.6, 7000, 6400, 0.36], cloud: [1, 1.15, 1.2, 0.2], far: 0.25, fog: [0.00002, 900, 1500, 0.6],
      day: { hor: [0.37, 0.45, 0.56], zen: [0.17, 0.235, 0.37], glow: [0.2, 0.2, 0.18], sun: 1.35, sky: 0.8, haze: 0.15 },
      sunset: { hor: [0.7, 0.4, 0.37], zen: [0.18, 0.18, 0.38], glow: [0.6, 0.25, 0.12], sun: 2.8, sky: 1.23, mir: 0.85, haze: 0.12 } },
    storm: { veil: 1, late: [2.35, 13], grey: 0.75, wet: 1, fall: 1, wind: 0.3, bolts: 1, deck: [1, 9500, 5000, 0.34], cloud: [0.8, 0.9, 1, 0.1], low: 0.22, far: 0.35, fog: [0.00003, 900, 1500, 0.7], k: 7,
      day: { hor: [0.24, 0.3, 0.35], zen: [0.04, 0.056, 0.095], glow: [0, 0, 0], sun: 0.11, sky: 3.4, mir: 2.1, haze: 0.2 },
      sunset: { hor: [0.75, 0.3, 0.13], zen: [0.055, 0.045, 0.11], glow: [0.4, 0.14, 0.05], sun: 0.84, sky: 2.55, mir: 0.68, haze: 0.2 } },
  };
  const F = v => ({ value: v }), U = Object.assign(LI.U, { weSky: F(new T.Vector3(-4, 2, 10)), weWet: F(0), weRef: F(new T.Vector4()), weDim: F(0), weSnow: F(0), weRain: F(0), weFog: F(new T.Vector4()), weT: F(0), weG: F(new T.Vector3()), weCl: F(new T.Vector4(1, 1, 1, 0)), weFar: F(new T.Vector2(0, 0.55)),
    tRoad: F(null), weRoad: F(0), weRoadM: F(new T.Matrix4()), weMir: F(0),   // (the wet road's mirror picture, whether there is one, the matrix it was drawn with; 1 while it is drawn)
    tCov: F(null), weEye: F(new T.Vector3()), weFoot: F(0),   // (what is under cover, see cover; the camera, in 3D the middle of the two eyes; the sky's colour over the mountains' foot)
    tSoft: F(null), weSoft: F(0) });   // (the smeared picture of what stands further off, see soft below; how much of it shows)

  const WIDE = '0.86';   // (the smeared picture reaches a little past the screen: what is smeared in from there)

  // ---- the shaders: the light's own texts, added to, once, as the page loads ----
  // (the lie of the land under cover: how high the highest roof or deck over a place is, and how far into a covered tunnel it lies)
  const COV = `uniform sampler2D tCov; vec2 weCov( vec2 p ) { return textureLod( tCov, vec2( p.x, -p.y ) / 30720.0, 0.0 ).xy * vec2( 2040.0, 1.0 ); }`;
  // (swap: every one of these words must be there, once: a light whose text has changed would lose a part of the weather without a word)
  const swap = (part, ...ab) => { let t = LI[part]; for (let i = 0; i < ab.length; i += 2) { const n = t.split(ab[i]).length - 1; W.swaps++; if (n !== 1) { W.missed.push(part + ': ' + ab[i].slice(0, 80)); console.error('Weather: ' + (n ? 'more than one' : 'no') + ' "' + ab[i].slice(0, 80) + '" in the light\'s ' + part); } t = t.split(ab[i]).join(ab[i + 1]); } return LI[part] = t; };
  const into = () => {
  const was = LI.SKY, SKY = swap('SKY', 'exp( -4.0 * h )', 'exp( weSky.x * h )', 's * 2.0', 's * weSky.y', 'vec3 skyAt(', `uniform vec3 weSky; uniform vec4 weFog; uniform float weSnow;
// (how much of what is at p the fog hides: thickest on the ground, thinning upwards, summed along the line of sight; clear round you)
float weFogAt( vec3 p ) { float d = distance( p, cameraPosition ); if ( weFog.x <= 0.0 || d < weFog.z ) return 0.0; float u = ( p.y - cameraPosition.y ) / weFog.y, e = exp( -max( cameraPosition.y, 0.0 ) / weFog.y ) * ( abs( u ) < 0.01 ? 1.0 : ( 1.0 - exp( -u ) ) / u ); return weFog.w * ( 1.0 - exp( -weFog.x * ( d - weFog.z ) * e ) ); }
vec3 skyAt(`);
  swap('VERT', was, SKY);
  // Land and walls, before and after the light's own sums (liMatte, kept as liDry). Snow: on the land and trees by how far a face
  // looks up, and on roofs (not on the yellow lines of a raised road); grey level faces are road, ploughed. Wet: paving darker (not what is white: lines, and the blocks you must not hit), and over it the sky by formula, with what stands
  // near by on it from a mirror picture of its own (hires-view.js reflect: the cars, and the feet of what stands close), and what stands further off from a smeared one (soft, below). Every road
  // mirrors as if it lay level, a slope or a bank only less of it and the sky higher up, by how steep it is (s: coming on from its foot
  // up, no edge where it begins): each flat face of a bank mirroring by its own turn showed as a wedge, light or dark. The picture thins out as the road leaves the level it was drawn for: no edge to either)
  swap('FRAG', was, SKY, 'vec3 liMatte(', 'vec3 weB = vec3( -1.0 );\nvec3 liDry(', 'vec3 c = vec3( 0.0 ), N = liN; col = liDark( col );', 'if ( weB.x >= 0.0 ) base = weB; vec3 c = vec3( 0.0 ), N = liN; col = liDark( col );', 'col += base * c * liLamps;', 'float fo = 1.0 - weFogAt( p ); col += base * c * ( liLamps * fo ); vec3 dim = col;', 'return col; }', 'return mix( dim, col, fo ); }');   // (after sunset: lamps and lit windows fade in the fog as the land does)
  LI.FRAG += `
uniform float weWet; uniform vec4 weRef; uniform float weDim; uniform float weRain; uniform float weT; uniform vec3 weG; uniform sampler2D tRoad; uniform float weRoad; uniform mat4 weRoadM; uniform sampler2D tSoft; uniform float weSoft; flat varying float weBase;
${COV}
float weHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
// (rings where drops fall, square ones on their corners, as the flakes of snow are: one to a square of the ground at a time, elsewhere in it each time; small, thin and soon gone, none right by the eye, none under a roof or a deck)
float weRing( vec2 p, float dist, float open ) {
  if ( weRain < 0.5 || dist > 600.0 || dist < 40.0 || open <= 0.0 ) return 0.0;
  vec2 q = p / 13.0, id = floor( q ); float t = weT * 2.4 + weHash( id ) * 7.0, n = floor( t ); t -= n;
  float h = weHash( id + n * 0.37 ), d = abs( dot( abs( fract( q ) - 0.5 - ( vec2( h, fract( h * 57.3 ) ) - 0.5 ) * 0.5 ), vec2( 0.7071 ) ) - t * 0.2 ) * 13.0, w = 0.22 + dist * 0.0014;
  return open * ( 1.0 - smoothstep( w * 0.4, w, d ) ) * ( 1.0 - t ) * smoothstep( 40.0, 130.0, dist ) * ( 1.0 - smoothstep( 250.0, 600.0, dist ) ); }
vec3 liMatte( vec3 base, vec3 N, vec3 V, vec3 E, float nl, float lit ) {
  float mx = max( base.r, max( base.g, base.b ) ); bool paved = mx - min( base.r, min( base.g, base.b ) ) < 0.22 * mx + 0.004;
  if ( weSnow > 0.0 ) { vec3 b0 = base;
    bool line = base.g > base.r * 0.7 && base.b < base.g * 0.5 && base.r > 0.5, way = ! paved && vSpin < -0.5 && ( base.r > base.g * 1.5 || base.b > base.r * 1.2 && base.b > base.g * 0.9 ) && distance( base, vec3( 0.541, 0.286, 0.154 ) ) > 0.02, land = ! line && ! way && ( distance( base, weG ) < 0.02 || ! paved && vSpin < -0.5 || ( base.g > base.r * 1.15 && base.g > base.b * 1.15 ) );   // (line: a road's yellow one, swept with the road, up a hill as on the level. way: a dirt or ice road up a hill, swept as on the level too: it went under the snow, only its edges showed. Not the low walls beside it, that brown: snow lies on them)
    if ( ! land && N.y < 0.5 ) { float k = weCov( vWPos.xz ).y; E = max( E - liLand * ( 0.5 - 0.5 * N.y ) * 0.93 * min( 3.0 * k, 0.5 + 0.5 * k ), 0.0 ); }   // (in a covered tunnel no snow lies: its light left out, or the red roof glows)
    // (a tree: white on the upper part of each tier and dark green below, a clean line between, a little ragged (the game's own tree is one steep cone; two-tiered firs are a little flatter). Its steep faces half mixed with white were mint)
    bool tree = land && ! paved && vSpin > -0.5 && N.y < 0.45 && distance( base, weG ) > 0.02; float white = 0.0;
    if ( tree ) { base *= vec3( 0.32, 0.28, 0.45 ); if ( N.y > 0.1 ) { float h = vWPos.y - weBase, u = dot( vWPos.xz, normalize( vec2( -N.z, N.x ) ) ) / 21.0; h += 22.0 * abs( fract( u ) - 0.5 ) - ( N.y < 0.315 ? 210.0 : h < 180.0 ? 142.0 : 232.0 ); u = fwidth( vWPos.y ) * 0.7 + 0.01; white = smoothstep( -u, u, h ); } }
    base = mix( base, vec3( 0.8, 0.83, 0.87 ), weSnow * ( tree ? white : land ? smoothstep( 0.1, 0.4, N.y ) : ! paved && ! way && N.y > 0.4 && vWPos.y - weBase > 40.0 && ! ( base.g > base.r * 0.7 && base.b < base.g * 0.5 ) ? 1.0 : paved && N.y > 0.7 ? 0.05 : 0.0 ) ); weB = base * mix( 1.0, 0.35, min( 3.0 * distance( base, b0 ), 1.0 ) );
  }
  if ( weWet < 0.01 || N.y < ( paved ? 0.4 : 0.7 ) || paved && mx > 0.4 ) return liDry( base, N, V, E, nl, lit );
  if ( ! paved ) return liDry( base * ( weRain > 0.5 ? 0.88 : 1.0 ), N, V, E, nl, lit );
  vec2 cv = weCov( vWPos.xz ); float w = weWet * smoothstep( 0.4, 0.85, N.y ) * ( 1.0 - max( 0.0, cv.y - 0.2 ) * 1.25 ); if ( w < 0.004 ) return liDry( base, N, V, E, nl, lit ); vec3 c = liDry( base * ( 1.0 - weDim * w ), N, V, E, nl, lit );
  bool ln = liLean > 0.0; float up = clamp( ln ? dot( N, V ) : V.y, 0.0, 1.0 ), s = ln ? 0.0 : 90.0 * ( 1.0 - N.y ) * smoothstep( 0.0, 150.0, abs( vWPos.y - waterY ) ), f = 1.0 - up, h; f = weRef.x + weRef.y * pow( f, weRef.w ); h = max( 0.12 - abs( f - weRef.z ), 0.0 ); f = min( f, weRef.z ) - h * h * 2.083; f *= w / ( 1.0 + s );   // (weRef: how much it mirrors looked straight down on, how much more at a flat look, the most: it stays a road, eased into that, no line where it begins; how fast it comes. weDim: how much darker the wet asphalt itself is. ln: a banked road, one even slant: as wet as the level road it comes from, by how flat the look along it is; by the height of the eye alone all that lay above it was a wedge of another shade)
  vec3 mi = skyAt( normalize( vec3( -V.x, up + 0.05 * s, -V.z ) ) ) * min( liMir, 0.85 );
  if ( weRoad > 0.5 ) { float y = abs( vWPos.y - waterY ) + 1300.0 * liLean, k = 1.0 - smoothstep( 2.0, 24.0, y ); if ( y < 150.0 ) { vec4 q = weRoadM * vec4( vWPos, 1.0 ); q.xy /= q.w;
    if ( q.w > 0.0 && weSoft > 0.0 ) { vec4 m = textureLod( tSoft, 0.5 + ( q.xy - 0.5 ) * ${WIDE}, 0.0 ) * ( weSoft * ( 1.0 - smoothstep( 2.0, 150.0, y ) ) ); mi = mi * ( 1.0 - m.a ) + m.rgb; }   // (hills, ramps and buildings: faint, and soft)
    if ( k > 0.0 && q.w > 0.0 && q.x > 0.0 && q.x < 1.0 ) { vec4 m = textureLod( tRoad, q.xy, 0.0 );
      if ( m.a > 0.004 ) { vec3 o = sRGBToLinear( vec4( min( m.rgb / m.a, 1.0 ), 1.0 ) ).rgb; float x = min( o.r, min( o.g, o.b ) ); o += x < 0.04 ? sqrt( x * 0.16 ) - x : 0.04; mi = mix( mi, o / liExp, m.a * k ); } } } }
  return mix( c, mi, f ) + weRing( vWPos.xz, distance( vWPos, cameraPosition ), 1.0 - smoothstep( 24.0, 60.0, cv.x - vWPos.y ) ) * 0.35 * w * mi; }`;
  swap('WATER', 'skyAt( R + vec3( 0.0, 4.0 * fl, 0.0 ) ) * liMir', 'skyAt( R + vec3( 0.0, 4.0 * fl, 0.0 ) ) * min( liMir, weSky.z )', '+ f * mi;', '+ f * mi + weRing( vWPos.xz, dist, 1.0 - smoothstep( 24.0, 60.0, weCov( vWPos.xz ).x - vWPos.y ) ) * 0.3 * skyAt( vec3( 0.0, 1.0, 0.0 ) );');
  swap('CAR', '* liMir, smoothstep', '* min( liMir, weSky.z ), smoothstep');
  LI.HAZE += ` if ( weFog.x > 0.0 && dist > weFog.z ) { vec3 d = ( vWPos - cameraPosition ) / dist; col = mix( col, skyAt( normalize( vec3( d.x, max( d.y, 0.0 ), d.z ) ) ), weFogAt( vWPos ) ); }`;
  // (a flattened cloud's faces look further down, or up, than the shape's: which are its feet asked again, or light wedges lay across its underside)
  LI.CLOUD = ' float cw = length( instanceMatrix[ 1 ].xyz ) / max( length( instanceMatrix[ 0 ].xyz ), 1e-6 ); bool foot = tone > 1.5 || cw < 0.6 && fnn.y < -0.25 * length( vec3( fnn.x * cw, fnn.y, fnn.z * cw ) );' + swap('CLOUD', 'tone > 1.5', 'foot', 'mix( liZen, liHor, 0.55 )', 'mix( liZen, liHor, weFar.y )') + ' vC = mix( vC * ( foot ? weCl.z : cs > 0.08 ? weCl.x : weCl.y ), skyAt( normalize( vW - cameraPosition ) ), min( 1.0, weCl.w + ( cameraPosition.y < 0.5 ? 0.45 : 0.0 ) ) );';   // (fainter in the mirror picture: on a wet road their outlines looked like stains)
  LI.CLOUDU = 'uniform vec4 weCl; uniform vec2 weFar;';
  // (the far mountains: snowed, the sky's colour over them, more of it at their foot; and the land they run into there, as deep in the fog as
  // the land itself is that far off: no line between)
  swap('HILLS', '+ skyLight( n ) ); if (', '+ skyLight( n ) ); if ( weSnow > 0.0 ) c = mix( c, vec3( 0.75, 0.78, 0.83 ) * ( liSun * max( dot( n, liDir ), 0.0 ) + skyLight( n ) ), 0.72 ); c = mix( c, skyAt( d ), mix( weFar.x, max( weFar.x, weFoot ), 1.0 - smoothstep( 0.0, 0.45, vUv.y ) ) ); if (',
    ', liHaze.z ); if ( liLamps > 0.0 ) f', ', liHaze.z ); f = mix( f, skyAt( normalize( vec3( d.x, 0.0, d.z ) ) ), weFoot ); if ( liLamps > 0.0 ) f');
  LI.HILLSU = ' uniform vec2 weFar; uniform float weFoot;';

  // (a mirror picture's pixels, their last word (and a car's faces told front from back the other way round, being
  // mirrored: hires-material.js). For the road, and not the water: wet asphalt is rough, and shows crisp only what is near it; what stands higher or further off melts into the sky it mirrors by formula. Without that a hill's top was a hard line right
  // across the road, and the road below it the colour of the hill. Of the track, what stands up and not what lies flat or slopes: a bank
  // mirrored itself on itself, a smudge at its foot)
  LI.MIRROR = (solid, car) => ` if ( weMir > 0.5 ) { float k = ( 1.0 - smoothstep( 18.0, 110.0, vWPos.y - waterY ) ) * ( 1.0 - smoothstep( 900.0, 2100.0, dist ) )${car ? '' : ' * ( 1.0 - smoothstep( 0.3, 0.7, vFace.z ) )'}; gl_FragColor${solid ? '' : '.a'} *= k; }`; LI.MIRRORU = '\nuniform float weMir;';
  // (a tree's foot, for the snow on it by height)
  // (and each face lit by its whole polygon's plane, fn: where a bank's polygon is a hair off flat, its splinters stood upright, not wet: a dark thread across the road where two pieces meet.)
  const vm = LI.VMAIN; LI.VERT += ' flat varying float weBase;'; LI.VMAIN = car => (car ? '' : `if ( dot( fn, fn ) > 0.25 ) { vec3 n = fn;
#ifdef USE_INSTANCING
      n = mat3( instanceMatrix ) * n;
#endif
      n = normalize( mat3( modelViewMatrix ) * n ); fN = dot( n, mvPosition.xyz ) > 0.0 ? -n : n; vFace.x = dot( fN, ( viewMatrix * vec4( sW, 0.0 ) ).xyz ); vFace.z = abs( inverseTransformDirection( fN, viewMatrix ).y ); }
    `) + vm(car) + `
#ifdef USE_INSTANCING
    weBase = instanceMatrix[ 3 ].y;
#else
    weBase = 0.0;
#endif`;
  W.on = true; LI.made++; hook();   // (LI.made: hires-light.js writes them all anew at the next set)
  };

  // ---- the choice ----
  const W = { WX, U, name: 'clear', on: false, wet: false, P: null, swaps: 0, missed: [] }, lum = c => 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2];
  // (dusk and night, which list no colours: the hour's own sky, greyed (less at dusk: it keeps its purple), darker at dusk than the clear one, with a weaker sun or moon; under a
  // closed sky no stars and no moon. How much of its light reaches the land: late, for each weather, so that the road is always a
  // little darker at dusk than at sunset, and darker again by night, but never black)
  const other = (h, w, i) => { const gr = w.grey * (i ? 1 : 0.55), g = (c, t) => { const l = lum(c); return c.map((x, i) => x + (l * t[i] - x) * gr); }, m = i ? 0.9 : 0.68, v = w.veil; return { hor: g(h.hor, [0.92, 1, 1.12]).map(x => x * m), zen: g(h.zen, [0.9, 1, 1.2]), glow: h.glow.map(x => x * 0.3), sun: h.sun * (i ? 0.65 : 0.35), sky: w.late[i], haze: 0.15, stars: h.stars * (v ? 0 : 0.5) }; };
  const hook = () => {
  const set0 = LI.set, land0 = LI.land, frame0 = LI.frame;
  // (out of a race: no weather)
  LI.frame = (view, race) => { frame0(view, race); if (!race) { for (const m of [W.fall, W.bolt]) if (m) m.visible = false; if (W.deck) W.deck.show(false); W.at = null; } };
  // (snowed land throws back white)
  LI.land = c => { land0(U.weSnow.value ? new T.Color(0.7, 0.73, 0.77) : c); LI.ground = c.clone(); U.weG.value.set(c.r, c.g, c.b); if (U.weSnow.value) U.liGround.value.set(0.8, 0.83, 0.87); else if (U.weRain.value) U.liGround.value.multiplyScalar(0.88); };   // (liGround: the land far off, as liMatte below has it)
  LI.set = (name, o) => {
    const w = WX[W.name], h = LI.HOURS[name]; if (!h) { for (const m of [W.fall, W.bolt]) if (m) m.visible = false; if (W.deck) W.deck.show(false); W.wet = false; W.at = null; return set0(name); }
    U.weSnow.value = w.snow || 0; { const k = w.sheen || (w.wet ? WETS : DRY); U.weWet.value = 1; U.weRef.value.set(k[0], k[1], k[2], k[3]); U.weDim.value = k[4]; } U.weRain.value = w.fall === 1 ? 1 : 0; U.weFar.value.set(w.far || 0, w.low || 0.55); U.weFog.value.set(...(w.fog || [0, 1, 0, 0])); U.weCl.value.set(...(w.cloud || [1, 1, 1, 0])); if (name === 'night' && w.late) U.weCl.value.x *= w.veil ? 0.35 : 0.7;   // (no moon on the clouds' tops from under a closed sky)
    U.weSky.value.set(-(w.k || 4), W.name === 'clear' ? 2 : 0.5, W.name === 'clear' ? 10 : 0.85);
    set0(name, Object.assign({}, W.name === 'clear' ? null : Object.assign({ eye: null }, w[name] || other(h, w, name === 'night' ? 1 : 0)), o)); W.wet = true; W.P = LI.P; W.hor = U.liHor.value.clone(); W.zen = U.liZen.value.clone();   // (hor, zen: the sky between two flashes, by the moon's strength)
  };
  };
  // the weather wanted: the address's, whatever is chosen; else the menu's
  W.asked = ASKED || null; W.want = FX => ASKED || (WX[FX.weather] ? FX.weather : 'clear');
  // (chosen here, seen at the light's next set: hires-view.js, setHour, does both)
  W.set = name => { if (!WX[name]) return; if (name !== 'clear' && !W.on) into(); W.name = name; };

  // ---- what stands further off, in a wet road: hills, ramps, bridges, buildings, faint and smeared as on rough asphalt ----
  // SOFT, the one number: how much of it shows (0 none, 1 as strong as on still water). Drawn small, twice: first the whole track's
  // standing faces, one mesh made once a track, each shape in its one mean colour (a road up a hill the hill's: no second road
  // stands on its head in the real one), half way to grey in the sky's tint (grass made the road a lawn); then that picture
  // smeared, mostly up and down, each thing by how high it is: a road rough by so many degrees spreads what it mirrors by
  // Y / (Y + the eye's height), so a foot stays by its foot and a top melts away. No pixel of the screen does more than one read of it
  const SOFT = 1, SW = 320, SH = 320, OW = 160, OH = 80;
  // (what looks through the whole track: with the piece the game itself draws just then, round the camera, back in its place)
  const whole = (view, f) => {
    const M = new T.Matrix4(), was = view.hidden.filter(h => { h.im.getMatrixAt(h.j, M); return !M.elements[5]; });
    for (const h of was) h.im.setMatrixAt(h.j, h.m); try { return f(view); } finally { M.makeScale(0, 0, 0); for (const h of was) h.im.setMatrixAt(h.j, M); }
  };
  function standing(view) {   // (one mesh of all that stands: place, the face's turn, colour)
    const pos = [], nor = [], col = [], a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), n = new T.Vector3(), e = new T.Vector3(), M = new T.Matrix4(), mean = new Map(), plain = new Map(), DT = root.StuntsDetail;
    // (a shape with parts of ours added: the game's own, without them. Smeared they do not tell, and on a track of trees they were 40% more to draw)
    const geo = im => { const u = im.userData; if (!DT || !DT.of(view.shapeName(u.hi))) return im.geometry; const k = u.hi + ':' + u.paint + ':' + u.layer, p = Math.max(0, u.paint); if (!plain.has(k)) plain.set(k, view.shapeGeo(u.hi, p, u.layer, view.shapeOnce(u.hi, p, true)) || im.geometry); return plain.get(k); };
    const each = (im, j, f) => { const g = geo(im), P = g.getAttribute('position'), C = g.getAttribute('color'), pat = g.getAttribute('pat'), I = g.index, k = I ? I.count : P.count, at = i => I ? I.getX(i) : i; if (j < 0) M.identity(); else im.getMatrixAt(j, M);
      for (let i = 0; i + 2 < k; i += 3) { const q = at(i); if (pat && pat.getX(q) < 0.5) continue; a.fromBufferAttribute(P, q).applyMatrix4(M); b.fromBufferAttribute(P, at(i + 1)).applyMatrix4(M); c.fromBufferAttribute(P, at(i + 2)).applyMatrix4(M);
        n.subVectors(b, a).cross(e.subVectors(c, a)); const s = n.length() / 2; if (s < 1) continue; f(n.divideScalar(s * 2), s, C, q); } };
    for (const im of view.statics.children) {
      const u = im.userData, g = im.geometry; if (u.hi == null || g.userData.flat || g.userData.fence || /^(bank|btur|[lr]ban)$/.test(view.shapeName(u.hi))) continue;   // (nor a banked road: what lies at its foot is its own beginning, and it stood there on its head, a dark wedge)
      if (!g.boundingBox) g.computeBoundingBox(); if (g.boundingBox.max.y < 40) continue;
      const land = view.isTerrain(u.hi) || view.isHillRoad(u.hi), key = land ? 'land' : u.hi + ':' + u.paint; let m = mean.get(key);
      if (!m) {   // (the mean of all that slopes, not of its sides alone: their red rails made a bank blush)
        mean.set(key, m = [0, 0, 0, 1e-6]); for (const o of land ? view.statics.children : [im]) each(o, -1, (n, s, C, q) => { if (Math.abs(n.y) < 0.95 && (!land || view.isTerrain(o.userData.hi))) { m[0] += C.getX(q) * s; m[1] += C.getY(q) * s; m[2] += C.getZ(q) * s; m[3] += s; } }); }
      for (let j = 0; j < im.count; j++) each(im, j, (n, s) => {
        if (Math.max(a.y, b.y, c.y) > 12 && (land ? Math.abs(n.y) > 0.05 : Math.abs(n.y) > 0.5 && Math.min(a.y, b.y, c.y) < 12)) for (const v of [a, b, c]) { pos.push(v.x, 1, v.z); nor.push(0, 0, 0); col.push(m[0] / m[3], m[1] / m[3], m[2] / m[3]); }   // (and the floor of a hill or a ramp: the road that climbs it looks in there, and saw what lies behind through it, a pale blot on the slope)
        if (s < 150 || Math.max(a.y, b.y, c.y) < 12 || Math.abs(n.y) > 0.95 && (land || Math.min(a.y, b.y, c.y) < 40)) return;   // (not what lies flat, nor bits too small to tell)
        for (const v of [a, b, c]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(m[0] / m[3], m[1] / m[3], m[2] / m[3]); } });
    }
    const g = new T.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new T.Float32BufferAttribute(v, 3)); return g;
  }
  function smear() {
    if (W.S) return W.S;
    const rt = (w, h, f, d, C = T.WebGLRenderTarget) => new C(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: f, magFilter: f, depthBuffer: d }), u = Object.assign({}, U, { eyeH: F(1) }), v = { t: F(null), axis: F(new T.Vector4()), up: F(new T.Vector3()), K: F([]) };
    const S = W.S = { a: rt(SW * 1.5, SH, T.LinearFilter, true, T.WebGLMultisampleRenderTarget), b: rt(OW, OH, T.LinearFilter, false), cam: new T.Camera(), sc: new T.Scene(), sm: new T.Scene(), u, v };
    const g = new T.BufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new T.Float32BufferAttribute(9, 3));   // (as standing's will be)
    S.mesh = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: u,
      vertexShader: `attribute vec3 color; centroid varying vec3 vC; centroid varying float vY; ${LI.SKY}
void main() {
  vec3 vWPos = position, N = normal; float dist = distance( position, cameraPosition ); vec4 e = vec4( cameraPosition.x, - cameraPosition.y, cameraPosition.z, 0.0 ); if ( dot( N, N ) < 0.5 ) N = normalize( vec3( normalize( e.xz - position.xz + 0.001 ) * 0.4, 0.9 ).xzy ); else if ( dot( N, e.xyz - position ) < 0.0 ) N = -N;   // (towards the eye itself, over the road; a floor as the slope before it)
  vec3 col = mix( color, vec3( 0.8, 0.83, 0.87 ), weSnow * smoothstep( 0.1, 0.4, N.y ) ) * ( skyLight( N ) + liSun * max( dot( N, liDir ), 0.0 ) ); const vec3 LU = vec3( 0.3, 0.55, 0.15 );
  col = mix( col, dot( col, LU ) / dot( liHor, LU ) * liHor, 0.5 );
  ${LI.HAZE}
  vC = col * min( liMir, 0.85 ) * 0.85; vY = position.y; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`,
      fragmentShader: 'centroid varying vec3 vC; centroid varying float vY; uniform float eyeH;\nvoid main() { if ( vY < 0.5 ) discard; gl_FragColor = vec4( vC, 20.02 + vY / ( vY + eyeH ) ); }' }));   // (20: what is there counted with how high it is, see below)
    // (each thing's own smear, gathered: how likely it is that a ray from this place on the road, tipped at random, meets it. Nothing nearer the
    // horizon than here: that is road beyond the thing's foot, not sky, and is not counted, or every foot would pale.
    // K: where it is read, up and across (y: towards the horizon; steps closer together near by), how much each counts, and how much an empty place there. Rows and
    // columns a little apart, each on rows of its own: an edge that moves crosses them one by one, in a row it jerked. One read is of four pixels, right
    // between them, and each of those the mean of four samples: 16 places at once, nothing slips through between two reads. How many of the 16 are
    // anything, and how high on the mean, both from the one number: 20 for each and its height, never more than 16.4 together)
    for (let j = 0; j < 12; j++) for (let i = 0; i < 5; i++) { let y = (j + (i * 2 % 5 + 0.5) / 5) * 2.5 - 15, x = (i + (j * 0.618034 + 0.4) % 1) * 2.4 - 6, p = (1 + 0.032 * y * y) * (1 + 0.0625 * x * x);
      y *= 1 + 0.01067 * y * y; x *= 1 + 0.02083 * x * x; p *= Math.max(0, 1 - y * y / 2600) * Math.max(0, 1 - x * x / 121); v.K.value.push(new T.Vector4(x, y, p, y < 0 ? p * Math.exp(-0.5 * (y * y / 424.4 + x * x / 36)) / 123.6 : 0)); }
    S.quad = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: v,
      vertexShader: 'varying vec2 vU; void main() { vU = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader: `varying vec2 vU; uniform sampler2D t; uniform vec4 axis; uniform vec3 up; uniform vec4 K[ 60 ];
void main() { vec4 c = vec4( 0.0 ); float B = 1e-6; const vec2 Z = vec2( ${SW * 1.5}.0, ${SH}.0 );
  float h = dot( up, vec3( vU, 1.0 ) ); if ( h < -0.05 ) { gl_FragColor = vec4( 0.0 ); return; }   // (the picture's half above the horizon: never seen)
  for ( int i = 0; i < 60; i ++ ) { vec4 k = K[ i ], s = textureLod( t, floor( ( vU + axis.xy * k.y + axis.zw * k.x ) * Z + 0.5 ) / Z, 0.0 ); float q = s.a * 0.8, n = floor( q + 0.08 );
    if ( n > 0.5 ) { float r = clamp( ( q / n - 1.0 ) * 20.0, 0.0, 1.02 ), sv = 2.6 + 18.0 * r, sh = 1.7 + 4.3 * r, w = k.z * exp( -0.5 * ( k.y * k.y / ( sv * sv ) + k.x * k.x / ( sh * sh ) ) ) / ( sv * sh ); n *= 0.0625; c += w * vec4( s.rgb, n ); B += w * n + k.w * ( 1.0 - n ); }
    else B += k.w; }
  gl_FragColor = c * ( 1.0 - 0.8 * smoothstep( 0.05, 0.4, h ) ) / B; }` }));
    S.mesh.frustumCulled = S.quad.frustumCulled = false; S.sc.add(S.mesh); S.sm.add(S.quad); S.cam.matrixAutoUpdate = false; S.a.part = 'mirror, far things on a road'; S.b.part = 'mirror, the same smeared'; return S;   // (part: its name in the performance log)
  }
  W.STR = SOFT;
  W.soft = (view, mir) => {
    const r = view.r, k = +W.STR || 0; U.weSoft.value = 0; if (!k || !view.statics.children.length) return;
    const S = smear();
    if (S.of !== view.wkey) { S.of = view.wkey; S.mesh.geometry.dispose(); S.mesh.geometry = whole(view, standing); }
    const c = S.cam, P = c.projectionMatrix.copy(mir.projectionMatrix).elements, z = +WIDE, n = 20, f = 40000; for (const i of [0, 8, 5, 9]) P[i] *= z; P[10] = -(f + n) / (f - n); P[14] = -2 * f * n / (f - n);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.matrixWorld.copy(mir.matrixWorld); c.matrixWorldInverse.copy(mir.matrixWorldInverse);
    S.u.eyeH.value = Math.max(5, view.cam.matrixWorld.elements[13] - 0.5);
    // (which way is up in the picture, the camera leaning or not: towards the horizon, in steps of a 320th of it)
    { const m = c.matrixWorldInverse.elements; let x = -m[4], y = -m[5]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; S.v.axis.value.set(x / SW, y / SH, y / SW, -x / SH);
      const w = c.matrixWorld.elements, a = w[1] / P[0], b = w[5] / P[5], d = a * P[8] + b * P[9] - w[9]; S.v.up.value.set(2 * a, 2 * b, d - a - b); }   // (how steeply up the picture looks there)
    const was = r.getRenderTarget(), sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    S.v.t.value = null; U.tSoft.value = null; r.setRenderTarget(S.a); r.clear(); r.render(S.sc, c);
    S.v.t.value = S.a.texture; r.setRenderTarget(S.b); r.render(S.sm, c);
    r.setRenderTarget(was); r.shadowMap.autoUpdate = sm; U.tSoft.value = S.b.texture; U.weSoft.value = k;
  };

  // ---- what falls: a boxful of drops or flakes round the camera, each coming in again on the other side of it ----
  const BOX = new T.Vector3(900, 620, 900);
  function falling() {
    const N = 2200, g = new T.InstancedBufferGeometry(), s = new Float32Array(N * 3); let r = 1990; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < s.length; i++) s[i] = rnd();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('seed', new T.InstancedBufferAttribute(s, 3)); g.instanceCount = N;
    const m = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { ...U, box: { value: BOX }, off: { value: new T.Vector3() }, streak: { value: new T.Vector3(0, -20, 0) }, px: { value: 0.002 }, kind: { value: 1 } },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 seed; uniform vec3 box; uniform vec3 off; uniform vec3 streak; uniform float px; uniform float kind; uniform float weT; uniform vec3 weEye; ${COV} flat varying vec4 vC;${LI.SKY}
void main() {
  vec3 q = fract( seed + off ) - 0.5, p = weEye + q * box; vec4 a; float al = ( 1.0 - smoothstep( 0.36, 0.5, max( abs( q.x ), abs( q.z ) ) ) ) * ( 1.0 - smoothstep( 0.42, 0.5, abs( q.y ) ) );   // (round the camera, in 3D the middle of the two eyes: each sees it from its own side)
  bool out_ = p.y < 0.0 || cameraPosition.y < 0.5;   // (under the ground; or the mirror picture's camera, which sees none)
  if ( weCov( p.xz ).x > p.y - 6.0 ) out_ = true;   // (none in a tunnel or under a deck)
  if ( kind < 1.5 ) {   // (rain: a thin line from where the drop is to where it was, as seen from the moving car)
    a = viewMatrix * vec4( p, 1.0 ); vec4 b = viewMatrix * vec4( p - streak * ( 0.7 + 0.6 * seed.x ), 1.0 ); float w = max( 0.17, -a.z * px * 0.6 );
    vec3 s = normalize( cross( a.xyz, b.xyz - a.xyz ) + vec3( 1e-5, 0.0, 0.0 ) ); if ( b.z > -30.0 ) out_ = true; a = mix( a, b, position.y ); a.xyz += s * position.x * w;
    vC = vec4( liTone( liHor * 1.15 + liZen * 0.3 + 0.06 ), al * 0.42 * smoothstep( 60.0, 180.0, -a.z ) );
  } else {   // (snow: small flat lozenges, turning as they sway down)
    float u = weT * ( 0.6 + seed.x ) + seed.y * 40.0; p += vec3( sin( u ), 0.0, cos( u * 0.83 ) ) * 9.0; a = viewMatrix * vec4( p, 1.0 );
    float w = max( 1.0 + 1.0 * seed.z, -a.z * px * 0.9 ); vec2 c = position.y < 0.5 ? position.x < 0.0 ? vec2( 0.0, -1.0 ) : vec2( 1.0, 0.0 ) : position.x > 0.0 ? vec2( 0.0, 1.0 ) : vec2( -1.0, 0.0 ); c.x *= 0.45 + 0.5 * abs( cos( u * 1.7 ) ); a.xy += c * w; if ( a.z > -45.0 ) out_ = true;
    vC = vec4( liTone( 0.8 * skyLight( vec3( 0.0, 1.0, 0.0 ) ) + liSun * 0.6 + 0.12 ), al * 0.95 );
  }
  gl_Position = out_ ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * a;
#include <logdepthbuf_vertex>
}`,
      fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nflat varying vec4 vC;\nvoid main() {\n#include <logdepthbuf_fragment>\n  gl_FragColor = vC;\n#include <encodings_fragment>\n}' }));
    m.frustumCulled = false; m.renderOrder = 50; return m;
  }
  // (lightning: a jagged ribbon from the clouds to the ground, far off, with a fork or two; another shape each time)
  function bolt() {
    const m = new T.Mesh(new T.BufferGeometry(), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { a: { value: 0 } }, vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n#include <logdepthbuf_vertex>\n}',
      fragmentShader: '#include <common>\n#include <logdepthbuf_pars_fragment>\nuniform float a;\nvoid main() {\n#include <logdepthbuf_fragment>\n  gl_FragColor = vec4( 0.93, 0.92, 1.0, a ); }' }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 40; return m;
  }
  // (ahead, within some 49 degrees of where the camera looks: by its matrix, the only thing the view sets)
  W.strike = (view, now, ang) => {
    const f = new T.Vector3(0, 0, -1).transformDirection(view.cam.matrixWorld), R = Math.random, a = ang != null ? ang : (R() - 0.5) * 1.7, h = Math.atan2(f.x, -f.z) + a, D = 15000 + R() * 9000, out = [];
    const X = Math.cos(h), Z = Math.sin(h), quad = (x0, y0, x1, y1, w0, w1) => { for (const [x, y] of [[x0 - w0, y0], [x0 + w0, y0], [x1 + w1, y1], [x0 - w0, y0], [x1 + w1, y1], [x1 - w1, y1]]) out.push(x * X, y, x * Z); };
    const run = (x, y, end, w, dx, fork) => { while (y > end) { const ny = Math.max(end, y - 380 - R() * 620), nx = x + (R() - 0.5) * 900 + dx, nw = Math.max(24, w * 0.92); quad(x, y, nx, ny, w, nw); if (fork && R() < 0.28) run(nx, ny, ny - 900 - R() * 1500, nw * 0.45, dx + (R() < 0.5 ? -330 : 330), false); x = nx; y = ny; w = nw; } };
    run(0, 6000, 0, 95, (R() - 0.5) * 200, true);
    W.bolt.geometry.dispose(); W.bolt.geometry = new T.BufferGeometry(); W.bolt.geometry.setAttribute('position', new T.Float32BufferAttribute(out, 3));
    const c = view.camPos || f; W.bolt.position.set(c.x + Math.sin(h) * D, 0, c.z - Math.cos(h) * D);   // (no camera yet: the page loads, hires-surprise.js)
    W.hit = now;
  };

  // What is under cover, one small picture of the whole track from straight above (30 units a dot, made as a track is built): how high
  // the highest level face over each place is (red, in steps of 8), nothing falls or splashes below it; and how deep in a covered
  // tunnel it lies (green, a fifth at its mouths, all of it 400 units in), dry and out of the snow's light. A bridge's road stays wet: no
  // line across it
  W.cover = view => {
    const N = 1024, S = 30720 / N, A = new Uint8Array(N * N * 2), M = new T.Matrix4(), p = [0, 1, 2].map(() => new T.Vector3()), tun = [];
    for (const im of view.statics.children) {
      if (view.isTerrain(im.userData.hi)) continue;
      const g = im.geometry, P = g.attributes.position, tri = []; g.boundingBox || g.computeBoundingBox(); const bb = g.boundingBox, inn = (v, a, b) => v > a && v < b;
      for (let k = 0; k + 2 < P.count; k += 3) { p.forEach((v, i) => v.fromBufferAttribute(P, k + i)); if (Math.max(p[0].y, p[1].y, p[2].y) < 60) continue; const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])); if (Math.abs(n.y) > 0.35 * n.length()) tri.push(k); }
      const covered = inn(bb.max.x, 250, 290) && inn(bb.max.y, 130, 160) && inn(bb.max.z, 500, 520);   // (the walled tunnel, known by its size)
      for (let j = 0; j < im.count; j++) {
        im.getMatrixAt(j, M); const e = M.elements; if (!e[5]) continue;
        if (covered) tun.push(Math.abs(e[0]) > 0.5 ? { x: 1, c: e[12], a: -e[14] - 512, b: -e[14] + 512 } : { x: 0, c: -e[14], a: e[12] - 512, b: e[12] + 512 });
        for (const k of tri) {
          p.forEach((v, i) => { v.fromBufferAttribute(P, k + i).applyMatrix4(M); v.x /= S; v.z /= -S; }); const [a, b, c] = p, D = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(D) < 1e-6) continue; const [ea, eb, ec] = [[b, c], [c, a], [a, b]].map(([p, q]) => 0.8 * Math.hypot(p.x - q.x, p.z - q.z) / Math.abs(D));   // (each face a dot larger all round: no drops along the inside of a tunnel's walls)
          const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)) - 1), x1 = Math.min(N - 1, Math.floor(Math.max(a.x, b.x, c.x)) + 1), z0 = Math.max(0, Math.floor(Math.min(a.z, b.z, c.z)) - 1), z1 = Math.min(N - 1, Math.floor(Math.max(a.z, b.z, c.z)) + 1);
          for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const u = ((b.z - c.z) * (x + 0.5 - c.x) + (c.x - b.x) * (z + 0.5 - c.z)) / D, w = ((c.z - a.z) * (x + 0.5 - c.x) + (a.x - c.x) * (z + 0.5 - c.z)) / D; if (u < -ea || w < -eb || u + w > 1 + ec) continue; const i = (z * N + x) * 2, h = Math.min(255, Math.ceil(Math.min(Math.max(a.y, b.y, c.y), Math.max(Math.min(a.y, b.y, c.y), u * a.y + w * b.y + (1 - u - w) * c.y)) / 8 - 0.01)); if (h > A[i]) A[i] = h; }
        }
      }
    }
    // (pieces of a tunnel in a row are one)
    tun.sort((a, b) => a.x - b.x || a.c - b.c || a.a - b.a); for (let i = 1; i < tun.length;) { const a = tun[i - 1], b = tun[i]; if (a.x === b.x && Math.abs(a.c - b.c) < 9 && b.a - a.b < 9) { a.b = Math.max(a.b, b.b); tun.splice(i, 1); } else i++; }
    for (const t of tun) for (let u = Math.max(0, Math.floor(t.a / S)); u < Math.min(N, t.b / S); u++) { const d = Math.min(1, Math.max(0, Math.min((u + 0.5) * S - t.a, t.b - (u + 0.5) * S) / 400)), v = Math.round(255 * (0.2 + 0.8 * d * d * (3 - 2 * d))); for (let w = Math.max(0, Math.floor((t.c - 300) / S)); w < Math.min(N, (t.c + 300) / S); w++) A[((t.x ? u : w) * N + (t.x ? w : u)) * 2 + 1] = v; }
    if (U.tCov.value) U.tCov.value.dispose();
    const x = U.tCov.value = new T.DataTexture(A, N, N, T.RGFormat, T.UnsignedByteType); x.internalFormat = 'RG8'; x.magFilter = x.minFilter = T.LinearFilter; x.needsUpdate = true;
  };

  // The second layer's clouds at heights where none cuts into another (or into the first layer's): run together, their outlines were
  // jagged. Each stays as near the height it had as it can. (top: a shape's height over each place under it, for one a unit wide)
  const HX = 40, HZ = 28, HS = 0.0625; let tops = null;
  const topOf = g => {
    const P = g.attributes.position, h = new Float32Array(HX * HZ), p = [0, 1, 2].map(() => new T.Vector3());
    for (let k = 0; k < P.count; k += 3) {
      p.forEach((v, i) => { v.fromBufferAttribute(P, k + i); v.x = v.x / HS + HX / 2; v.z = v.z / HS + HZ / 2; }); const X = p.map(v => v.x), Z = p.map(v => v.z), y = Math.max(p[0].y, p[1].y, p[2].y);
      for (let z = Math.max(0, Math.floor(Math.min(...Z))); z <= Math.min(HZ - 1, Math.max(...Z)); z++) for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(HX - 1, Math.max(...X)); x++) h[z * HX + x] = Math.max(h[z * HX + x], y);
    }
    return h;
  };
  const apart = (list, first, meshes, SPAN) => {
    tops = tops || meshes.map(m => topOf(m.geometry)); const C = 800, N = Math.ceil(SPAN / C), at = new Map(), wrap = v => ((v % N) + N) % N;
    const cells = (c, i) => { const h = tops[i % tops.length], co = Math.cos(c.turn), si = Math.sin(c.turn), R = Math.ceil(1.35 * c.s / C), X = Math.floor(c.x / C), Z = Math.floor(c.z / C), out = [];
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const dx = ((X + a + 0.5) * C - c.x) / c.s, dz = ((Z + b + 0.5) * C - c.z) / c.s, u = Math.floor((co * dx - si * dz) / HS + HX / 2), v = Math.floor((si * dx + co * dz) / HS + HZ / 2); const t = u >= 0 && u < HX && v >= 0 && v < HZ ? h[v * HX + u] * c.s * c.w : 0; if (t) out.push([wrap(Z + b) * N + wrap(X + a), t]); }
      return out; };
    const put = (c, q) => { for (const [k, t] of q) { if (!at.has(k)) at.set(k, []); at.get(k).push(c.y, t); } };
    first.forEach((c, i) => put(c, cells(c, i)));
    for (const [c, i] of list.map((c, i) => [c, i]).filter(q => q[0].s).sort((a, b) => a[0].y - b[0].y)) {
      const q = cells(c, i), no = []; for (const [k, t] of q) { const L = at.get(k); if (L) for (let j = 0; j < L.length; j += 2) no.push([L[j] - t - 120, L[j] + L[j + 1] + 120]); }
      no.sort((a, b) => a[0] - b[0]); let up = c.y; for (const [a, b] of no) if (up > a && up < b) up = b;
      let dn = c.y; no.sort((a, b) => b[1] - a[1]); for (const [a, b] of no) if (dn > a && dn < b) dn = a;
      c.y = dn > 4600 && c.y - dn < up - c.y ? dn : up; put(c, q);
    }
  };

  // (a weather's second layer of clouds, its places worked out once)
  const sheets = {}, layer = view => { if (!W.deck) { W.deck = new root.StuntsClouds(view.scene, { count: 120, seed: 77 }); W.deck.show(false); W.deck.base = W.deck.list.map(c => ({ ...c, r: (c.y - 4500) / 5200 })); } };
  function sheet(view, name) {
    const of = name + !!view.clouds3; layer(view); if (sheets[of]) return sheets[of]; const [n, s, y, f] = WX[name].deck, list = sheets[of] = W.deck.base.map((c, i) => ({ ...c, s: i % 10 < n * 10 ? s * (0.7 + 0.6 * c.w - 0.3) : 0, y: y + c.r * 2600, w: f * (0.8 + 0.4 * c.r) }));
    apart(list, view.clouds3 ? view.clouds3.list : [], W.deck.meshes, 104000); return list;
  }
  const drops = view => { if (!W.fall) { view.scene.add(W.fall = falling()); W.fall.visible = false; } };
  const flash = (view, now) => { if (!W.bolt) { view.scene.add(W.bolt = bolt()); W.strike(view, now); W.hit = null; W.warm = 1; } };   // (seen through on its first picture: its shader made then, not as it strikes)
  // (made and compiled ahead, one piece at a time, while the menus are up: hires-surprise.js; kinds: the weathers that may come)
  W.learn = () => { if (!W.on) into(); };
  W.parts = (view, kinds) => { const l = kinds.map(k => WX[k]), some = f => l.some(f), out = []; if (some(w => w.fall)) out.push(() => drops(view)); if (some(w => w.bolts)) out.push(() => flash(view, 0)); if (root.stuntsFx.road) out.push(smear);
    if (root.StuntsClouds && some(w => w.deck)) { out.push(() => layer(view)); for (const k of kinds) if (WX[k].deck) out.push(() => sheet(view, k)); } return out; };
  W.scenes = () => W.S && root.stuntsFx.road ? [[W.S.sc, W.S.cam, W.S.a], [W.S.sm, W.S.cam, W.S.b]] : [];
  // What of a weather lies on the land, for a race and for the track screen
  W.land = view => {
    if (W.coverOf !== view.wkey) { W.coverOf = view.wkey; whole(view, W.cover); }
    const f = U.weFog.value, u = -Math.max(view.camPos.y, 1) / f.y; U.weFoot.value = f.x ? f.w * (1 - Math.exp(-f.x * 40000 * Math.exp(u) * (1 - Math.exp(-u)) / u)) : 0;   // (as much fog as lies over the land's far edge)
  };

  // (and nothing left standing there from the last race: its drops, its bolt, its clouds, a flash cut short)
  W.still = () => { for (const m of [W.fall, W.bolt]) if (m) m.visible = false; if (W.deck) W.deck.show(false); if (W.hor && LI.P) { U.liHor.value.copy(W.hor); U.liZen.value.copy(W.zen); } };

  // Each picture of a race, after the light's own (hires-view.js). now: the effects' clock, which stands while the race does; clock: the display's
  const v = new T.Vector3(), slip = new T.Vector3(), camV = new T.Vector3();
  W.frame = (view, now, clock) => {
    if (!W.on) return;
    const w = WX[W.name], cam = view.camPos;
    U.weT.value = now / 1000 % 3600; U.weEye.value.copy(cam);
    W.land(view);
    // the clouds' second layer: larger, flatter, closer together. Solid as the first, so with Clouds with depth off there is none: only the game's flat ones
    const deck = !!w.deck && !!root.StuntsClouds && root.stuntsFx.sky3d && !NO3D;
    if (deck) {
      const of = W.name + !!view.clouds3; if (W.deckOf !== of) { W.deckOf = of; const l = sheet(view, W.name); W.deck.list = l; }
      W.deck.update(cam, now / 1000, view.domeMat.uniforms.horizon.value, view.cam);
    }
    if (W.deck) W.deck.show(deck);
    W.falls(view, now, clock);
  };
  // What falls round the camera, and the lightning: in a race, and on the track screen (its clock the display's)
  // (map: the track screen, whose camera goes round a whole track, thousands of units a second: what falls keeps with it, straight down but for the wind)
  W.falls = (view, now, clock, map) => {
    if (!W.on) return;
    const w = WX[W.name], cam = view.camPos; U.weT.value = now / 1000 % 3600; U.weEye.value.copy(cam);
    const dt = W.at == null ? 0 : Math.min(0.1, Math.max(0, now - W.at) / 1000); W.at = now;
    // (how the camera moves, evened out over a few pictures; a jump to another place is not movement. In dry weather too: rain chosen in a
    // paused race slants as the car was going)
    if (!(clock - W.clock < 1000 || W.cam && W.cam.distanceToSquared(cam) < 1e5)) { W.cam = null; camV.set(0, 0, 0); } W.clock = clock;   // (a long gap forgets it; not one in a pause, the page hidden or shaders made: the camera stands, with HD off a little aside, and so does the drops' slant)
    if (W.cam && dt > 0) { v.copy(cam).sub(W.cam).divideScalar(dt); if (v.length() < 6000) camV.lerp(v, Math.min(1, dt * 8)); else camV.set(0, 0, 0); } (W.cam = W.cam || new T.Vector3()).copy(cam);
    if (map) { W.cam = null; camV.set(0, 0, 0); }
    if (w.fall) {
      drops(view);
      const u = W.fall.material.uniforms, rain = w.fall === 1, k = rain ? 620 : 62; v.set(k * w.wind, -k, k * w.wind * 0.6);
      slip.addScaledVector(v, dt); for (const a of ['x', 'y', 'z']) { slip[a] = (slip[a] / BOX[a] % 1) * BOX[a]; u.off.value[a] = ((slip[a] - (map ? 0 : cam[a])) / BOX[a] % 1 + 1) % 1; }
      u.streak.value.copy(v).addScaledVector(camV, -0.45).multiplyScalar(1 / 26); u.kind.value = w.fall; u.px.value = 2 / (view.cam.projectionMatrix.elements[5] * Math.max(200, view.r.getContext().drawingBufferHeight));
    }
    if (W.fall) W.fall.visible = !!w.fall;
    // lightning: now and then, one soft flash that dies away (never a flicker)
    if (w.bolts) {
      flash(view, now);
      if (!W.next || W.next > now + 30000 || !(clock - W.seen < 1000)) W.next = now + 3500; W.seen = clock;   // (seen: a storm begun, or gone on after a while in the menus, waits for its first one)
      if (now > W.next) { W.strike(view, now); W.next = now + 7000 + Math.random() * 13000; }
      const t = (now - (W.hit == null ? -1e9 : W.hit)) / 1000, f = t < 0 || t > 1.2 ? 0 : t < 0.05 ? t / 0.05 : Math.exp(-(t - 0.05) * 5), P = W.hor, Z = W.zen;
      W.bolt.visible = f > 0.12 || W.warm > 0; W.warm = 0; W.bolt.material.uniforms.a.value = f > 0.12 ? Math.min(1, f * 1.6) : 0;
      U.liHor.value.set(P.x + 0.05 * f, P.y + 0.06 * f, P.z + 0.09 * f); U.liZen.value.set(Z.x + 0.07 * f, Z.y + 0.075 * f, Z.z + 0.14 * f);
    } else if (W.bolt) W.bolt.visible = false;
  };
  root.StuntsWeather = W;
  into();   // (at once: every hour's roads mirror a little, and no weather chosen later has shaders to make that the hour has not)
})(typeof window !== 'undefined' ? window : globalThis);
