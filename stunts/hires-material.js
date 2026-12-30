// The HD view's material (hires-view.js): three.js's standard material with the game's own shading patched in (the
// original look or the realistic one, shadows, the stipple masks, depth bias for decals, water, haze). Made by
// StuntsMaterial(env): env carries the view's shared constants and uniforms (hires-view.js builds it).
'use strict';
(function (root) {
  const T = root.THREE;
  let ENV, OG, GI_U, SH_RAW, SUN_DIR, ROOF, LINE_PX, CAR_P, HEAD, RIPPLE, CARPIC, SH_RANGE, SH_FADE, REFL, DEPTH, CARENV, ZVP, ZBIAS, ZSLICE, ONE_FRONT, NOCULL, shHw, NROOF, OG_SHADOW, SLOPE_K, GI_GLSL, RANKS, TIE_D, LOOK;
  // The line along a road's edges (hires-edge.js): spin under -1.5 all over it, one more from its one side to the other, its faces the
  // road's own colour. The paint comes on by how wide it is here on the screen, in dots (what spin changes by from one dot to the next, turned round)
  const paintIn = c => ENV.PAINT ? `
  if ( vSpin < -1.5 ) ${c} = mix( ${c}, vec3( ${ENV.PAINT.colour.map(v => v.toFixed(4)).join(', ')} ), smoothstep( ${ENV.PAINT.melt.map(v => v.toFixed(2)).join(', ')}, 1.0 / max( length( vec2( dFdx( vSpin ), dFdy( vSpin ) ) ), 1e-6 ) ) );` : '';
  // lit, fogged, shadowed; plus the original's 4x4 stipple masks and a depth bias for decals
  // grain: subtle world-space texture (asphalt, walls, ground); patch: broad colour variation (ground)
  function modernMaterial(o, grain = 0, patch = 0, car = false) {
    const lean = ENV.LEAN, refl = !!o.refl; if ('refl' in o) { o = Object.assign({}, o); delete o.refl; }
    if (lean) { o = Object.assign({}, o); delete o.envMap; delete o.envMapIntensity; }   // (nothing of it is drawn)
    const m = new (car && !lean ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)(Object.assign({ vertexColors: true, flatShading: true, side: T.DoubleSide, roughness: 0.92, metalness: 0 }, lean && car ? { flatShading: false, side: o.side == null ? T.DoubleSide : o.side } : o));
    if (OG) { grain = 0; patch = 0; }
    m.customProgramCacheKey = () => 'm' + grain + ':' + patch + ':' + car + ':' + !!(o.alphaToCoverage || o.transparent) + ':' + OG + ':' + (o.fog === false) + ':' + ENV.SH_HW + (lean ? ':lean' + (LIT ? 'lit' + LIT.made : '') + refl + (o.colorWrite === false) : '');
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, GI_U);
      sh.uniforms.shRawSun = SH_RAW.sun; sh.uniforms.shRawC0 = SH_RAW.c0; sh.uniforms.shRawC1 = SH_RAW.c1;
      sh.uniforms.sunDirW = SUN_DIR; sh.uniforms.roofA = ROOF.a; sh.uniforms.roofU = ROOF.u; sh.uniforms.roofLo = ROOF.lo; sh.uniforms.linePx = LINE_PX; sh.uniforms.carP = CAR_P; sh.uniforms.headP = HEAD.p; sh.uniforms.headD = HEAD.d; sh.uniforms.ripple = RIPPLE; sh.uniforms.tCarPic = CARPIC.tex; sh.uniforms.carPicOn = CARPIC.on; sh.uniforms.shRange = SH_RANGE; sh.uniforms.shFade = SH_FADE; sh.uniforms.tRefl = REFL.tex; sh.uniforms.reflOn = REFL.on; sh.uniforms.waterC = REFL.waterC; sh.uniforms.reflRes = REFL.res; sh.uniforms.waterY = REFL.level; sh.uniforms.depthC = DEPTH.c; sh.uniforms.depthNear = DEPTH.near; sh.uniforms.depthFar = DEPTH.far; sh.uniforms.depthAmt = DEPTH.amt; sh.uniforms.tCarEnv = CARENV.tex; sh.uniforms.carEnvOn = CARENV.on; sh.uniforms.carEnvSky = CARENV.sky; sh.uniforms.carEnvAmt = CARENV.amt; sh.uniforms.zVp = ZVP;
      sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>' + ZBIAS('rank', 'spin > 0.5', '1e-4', 'dot(fn, fn) > 0.25 ? mat3(modelViewMatrix) * zFn : transformedNormal', 'vec3 zFn = fn;\n#ifdef USE_INSTANCING\n  zFn = mat3(instanceMatrix) * fn;\n#endif'))
        .replace('#include <common>', '#include <common>\n' + (ZSLICE ? 'uniform vec2 zVp; ' : '') + 'uniform vec3 sunDirW; uniform float linePx;\nattribute float rank; attribute float pat; attribute float spin; attribute vec3 lofs; attribute float isec; attribute vec2 c2; attribute vec3 f0; attribute vec3 fn; varying float vOne; varying float vRank; varying float vPat; varying float vSpin; varying vec3 vWPos;')
        .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>\nvRank = rank; vPat = pat; vSpin = spin; vOne = 0.0;\nif (dot(fn, fn) > 0.25) { vec4 p0 = vec4(f0, 1.0); vec3 n0 = fn;\n#ifdef USE_INSTANCING\np0 = instanceMatrix * p0; n0 = mat3(instanceMatrix) * n0;\n#endif\nvec4 e0 = modelViewMatrix * p0; vOne = (dot(mat3(modelViewMatrix) * n0, -e0.xyz) > 0.0) == ${ONE_FRONT ? 'false' : 'true'} && ${NOCULL ? 'false' : 'true'} ? 1.0 : 0.0; }\n#ifdef USE_INSTANCING\nif (isec > 0.5) { float b = 32.0 - isec; float w = b < 16.0 ? c2.x : c2.y; if (mod(floor(w / exp2(mod(b, 16.0))), 2.0) > 0.5) vOne = 0.0; }\n#endif\nif (vOne > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n`)   // (left out only once the view's sector has had its say: put off the screen before it, faces it shows were missing)
        // lines (cables, letters on signs, a car's strokes): their built width, shrinking with distance, but
        // never under 0.3 of the original's pixels on screen (its pixel: 1/230 of a radian, its race projection),
        // nearby
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  float lw = length(lofs) * 0.7071;
  if (lw > 0.0) {
    vec4 c4 = vec4(position - lofs, 1.0);
    #ifdef USE_INSTANCING
    c4 = instanceMatrix * c4;
    #endif
    // (the floor itself thins out far away, to a fifth by 8 tiles: rows of distant fence posts drew as a solid
    // white band; under a pixel wide, the antialiasing draws them faint)
    float dz = -(modelViewMatrix * c4).z, want = dz * linePx / 460.0 * mix(1.0, 0.22, smoothstep(1200.0, 8000.0, dz));
    transformed = position - lofs + lofs * max(1.0, want / lw);
  }`)
        // the shapes' windings are not consistent (many faces' normals point inwards): the shadow lookup's normal
        // offset uses the normal turned towards the sun, never into the surface (else lit faces shadow themselves)
        .replace('#include <shadowmap_vertex>', () => T.ShaderChunk.shadowmap_vertex.replace('vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );',
          s => s + '\n\t\tif ( dot( shadowWorldNormal, sunDirW ) < 0.0 ) shadowWorldNormal = -shadowWorldNormal;'))
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  vec4 wp4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp4 = instanceMatrix * wp4;
  #endif
  vWPos = (modelMatrix * wp4).xyz;`);
      // (the lights that only cast a shadow (the near map's and the cars', no brightness of their own) not lit with: their
      // shadow is still looked up (getShadow keeps it apart, used below), but the full lighting sum for each, three times a
      // pixel for nothing, is left out)
      // (and the face's turn to the sun worked out once, before the lights' shadows are looked up: see ogNdlW)
      { const L = T.ShaderChunk.lights_fragment_begin.replace('IncidentLight directLight;', 'IncidentLight directLight;\n#if NUM_DIR_LIGHTS > 0\nogNdlW = dot( geometry.normal, directionalLights[ 0 ].direction );\n#endif'), k = L.indexOf('NUM_DIR_LIGHTS > 0 )'), j = L.indexOf('RE_Direct( directLight, geometry, material, reflectedLight );', k);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', () => k >= 0 && j > k ? L.slice(0, j) + (OG ? 'if ( false ) ' : 'if ( directionalLight.color.r + directionalLight.color.g + directionalLight.color.b > 0.0 ) ') + L.slice(j) : L); }
      // (the original look takes nothing from that sum at all (its colour is the palette's, see ogNdl below): none worked out,
      // the sun's neither, nor the baked light's share of it)
      // shadows fade out towards the edge of the shadow map instead of stopping at a hard line
      // (a car's shadow: how far along the sun's ray the car is, for its shadow a little lighter the higher it flies; only
      // the taps that see the car count, so the edge doesn't come out darker than the middle; m: the map's plain depths)
      const carD = m => `vec3 sc = shadowCoord.xyz / shadowCoord.w; vec2 tx = 1.5 / shadowMapSize;
    float d0 = unpackRGBAToDepth( texture2D( ${m}, sc.xy ) ), d1 = unpackRGBAToDepth( texture2D( ${m}, sc.xy + vec2( tx.x, 0.0 ) ) ), d2 = unpackRGBAToDepth( texture2D( ${m}, sc.xy - vec2( tx.x, 0.0 ) ) );
    float d3 = unpackRGBAToDepth( texture2D( ${m}, sc.xy + vec2( 0.0, tx.y ) ) ), d4 = unpackRGBAToDepth( texture2D( ${m}, sc.xy - vec2( 0.0, tx.y ) ) );
    float lim = sc.z - 0.0004, s = 0.0, n = 0.0;
    if ( d0 < lim ) { s += d0; n += 1.0; } if ( d1 < lim ) { s += d1; n += 1.0; } if ( d2 < lim ) { s += d2; n += 1.0; } if ( d3 < lim ) { s += d3; n += 1.0; } if ( d4 < lim ) { s += d4; n += 1.0; }
    float d = max( 0.0, sc.z - ( n > 0.0 ? s / n : d0 ) ) * shRange;`, sunM = ENV.SH_HW ? 'shRawSun' : 'shadowMap';
      sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>', () => shHw(T.ShaderChunk.shadowmap_pars_fragment.replace(
        'float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {',
        s => s.replace('getShadow', 'getShadowRaw').replace(' {', ';') + `
// Each map's shadow kept apart (told by their radius, which the soft filter doesn't use: 1 the sun's, 2 the near one, 3 and 4
// the two cars'): the sun's, reaching far; the near one round the camera, finer (NEAR_SH: the scenery's shadows close by
// crisp, handing over to the sun's at its edge); each car's own (CAR_SH).
float ogSunV = 1.0, ogNearV = 1.0, ogNearE = 2.0, ogCarV0 = 1.0, ogCarD0 = 0.0, ogCarV1 = 1.0, ogCarD1 = 0.0;
uniform float shRange; uniform vec2 shFade; uniform float giSoft; uniform float giTexW;${ENV.SH_HW ? ' uniform sampler2D shRawSun; uniform sampler2D shRawC0; uniform sampler2D shRawC1;' : ''}
// (the map's four texels round the point, weighed by how near each is: made hard again below (smoothstep), its edge runs
// straight between the texels as the soft filter's did, at a quarter of the soft filter's 16 lookups a map, each a texture
// read and an unpacking; the shadow maps are much of what a phone's or a laptop's graphics chip spends a frame on)
float ogShadow4( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, vec4 shadowCoord ) {
  vec3 sc = shadowCoord.xyz / shadowCoord.w; sc.z += shadowBias;
  if ( sc.z > 1.0 ) return 1.0;
${ENV.SH_HW ? `  return texture( shadowMap, sc );   // (the same four texels compared and weighed, by the graphics chip, in one lookup: see shadowHw)` : `  vec2 p = sc.xy * shadowMapSize - 0.5, f = fract( p ), ts = 1.0 / shadowMapSize, uv = ( floor( p ) + 0.5 ) * ts;
  float a = step( sc.z, unpackRGBAToDepth( texture2D( shadowMap, uv ) ) ), b = step( sc.z, unpackRGBAToDepth( texture2D( shadowMap, uv + vec2( ts.x, 0.0 ) ) ) );
  float c = step( sc.z, unpackRGBAToDepth( texture2D( shadowMap, uv + vec2( 0.0, ts.y ) ) ) ), d = step( sc.z, unpackRGBAToDepth( texture2D( shadowMap, uv + ts ) ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );`}
}
float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec2 e = abs( shadowCoord.xy / shadowCoord.w - 0.5 ) * 2.0;
  if ( max( e.x, e.y ) >= 1.0 ) return 1.0;   // (outside this map: no shadow from it, and nothing to look up)
${OG ? `  if ( ogNdlW <= 0.02 ) return 1.0;   // (the original look: a face turned from the sun is never shaded by a shadow (ogNdl below), so no map is read for it)
` : ''}  bool sun = shadowRadius < 1.5, near = !sun && shadowRadius < 2.5;
  // (the baked light's mode: no near map, and the sun's shadow soft, as sunlight is: its edge the softer the further the
  // shadow falls from what casts it; the blockers' average depth first, then that much blur, 16 taps turned per pixel)
  if ( giSoft > 0.5 && near ) return 1.0;
  float v;
  if ( giSoft > 0.5 && sun ) {
    vec3 sc = shadowCoord.xyz / shadowCoord.w; float zr = sc.z + shadowBias, rot = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) * 6.2831853;
    vec2 tx = 1.0 / shadowMapSize; float bs = 0.0, bn = 0.0;
    for ( int i = 0; i < 12; i ++ ) { float a = float( i ) * 2.39996 + rot, r = sqrt( ( float( i ) + 0.5 ) / 12.0 ) * 60.0;
      float d = unpackRGBAToDepth( texture2D( ${sunM}, sc.xy + vec2( cos( a ), sin( a ) ) * r * tx ) ); if ( d < zr ) { bs += d; bn += 1.0; } }
    if ( bn < 0.5 ) v = 1.0;
    else {
      float dz = max( 0.0, zr - bs / bn ) * shRange, rad = clamp( dz * 0.022 / giTexW, 1.2, 28.0 ), lit = 0.0;
      for ( int i = 0; i < 16; i ++ ) { float a = float( i ) * 2.39996 + rot, r = sqrt( ( float( i ) + 0.5 ) / 16.0 ) * rad;
        lit += unpackRGBAToDepth( texture2D( ${sunM}, sc.xy + vec2( cos( a ), sin( a ) ) * r * tx ) ) < zr ? 0.0 : 1.0; }
      v = lit / 16.0;
    }
  } else v = smoothstep( 0.42, 0.58, ogShadow4( shadowMap, shadowMapSize, shadowBias, shadowCoord ) );   // (the filtered edge's middle, made hard again: it runs straight between the map's texels)
  if ( !near ) v = mix( v, 1.0, smoothstep( 0.8, 0.98, max( e.x, e.y ) ) );   // (fading out at the map's edge; the near map hands over to the sun's instead)
  v = mix( v, 1.0, smoothstep( shFade.x, shFade.y, distance( vWPos, cameraPosition ) ) );   // (far off, a long fade by distance: the map's edge, sweeping ahead with the car, made shadows pop in)
  if ( sun ) ogSunV = v;
  else if ( near ) { ogNearV = v; ogNearE = max( e.x, e.y ); }
  else if ( v < 0.999 ) {   // (only in a car's shadow: elsewhere its height above the ground changes nothing)
${ENV.SH_HW ? `    if ( shadowRadius < 3.5 ) { ${carD('shRawC0')} ogCarV0 = v; ogCarD0 = d; } else { ${carD('shRawC1')} ogCarV1 = v; ogCarD1 = d; }` : `    ${carD('shadowMap')}
    if ( shadowRadius < 3.5 ) { ogCarV0 = v; ogCarD0 = d; } else { ogCarV1 = v; ogCarD1 = d; }`}
  }
  return v;
}
` + s.replace('getShadow', 'getShadowRaw'))) + `
#ifndef USE_SHADOWMAP
float ogSunV = 1.0, ogNearV = 1.0, ogNearE = 2.0, ogCarV0 = 1.0, ogCarD0 = 0.0, ogCarV1 = 1.0, ogCarD1 = 0.0;   // (?noshadow: no shadows, the rest as usual)
uniform float giSoft; uniform float giTexW;
#endif`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tRefl; uniform float reflOn; uniform vec3 waterC; uniform vec2 reflRes; uniform float waterY;
float ogNdlW = 1.0;   // (the face's turn to the sun, set as the lights begin; the shadow lookups and the original look's shading read the same one)
uniform vec3 depthC; uniform float depthNear; uniform float depthFar; uniform float depthAmt;
uniform vec4 roofA[${NROOF}]; uniform float roofLo[${NROOF}];
uniform samplerCube tCarEnv; uniform float carEnvOn; uniform vec3 carEnvSky; uniform float carEnvAmt; uniform vec4 carP[2]; uniform vec4 headP; uniform vec3 headD; uniform vec4 ripple[2]; uniform vec3 sunDirW; uniform sampler2D tCarPic; uniform float carPicOn;
varying float vRank; varying float vPat; varying float vSpin; varying vec3 vWPos; varying float vOne;
bool underRoof() { for ( int i = 0; i < ${NROOF}; i ++ ) { vec4 a = roofA[ i ]; if ( vWPos.x > a.x && vWPos.x < a.z && vWPos.z > a.y && vWPos.z < a.w && vWPos.y < roofLo[ i ] ) return true; } return false; }
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
.replace('vec3 outgoingLight = reflectedLight.directDiffuse', OG ? `// the original look: the palette colour as it is, darker only in a sun shadow (on faces towards the sun)
  float ogNdl = 1.0;
  #if NUM_DIR_LIGHTS > 0
  ogNdl = ogNdlW;
  #endif
  // (every shadow the same shade, a car's as the scenery's, and darker again where they overlap (a car's in a bridge's, the two
  // cars'); the scenery's from the near map close by, the sun's further off, mixed across the near map's edge; a car's a
  // little lighter the higher it flies)
  float scnV = mix( ogNearV, ogSunV, smoothstep( 0.7, 0.92, ogNearE ) ), ogShadow = min( scnV, min( ogCarV0, ogCarV1 ) );
  float shadeL = 1.0;
  if ( ogNdl > 0.02 ) {
    float K = giSoft > 0.5 ? 0.5 : ${OG_SHADOW.toFixed(3)};   // (darker in the baked light's mode: its shadows soft, they'd read faint)
    shadeL = 1.0 - K * ( 1.0 - scnV );
    shadeL *= 1.0 - K * ( 1.0 - 0.6 * smoothstep( 150.0, 1200.0, ogCarD0 ) ) * ( 1.0 - ogCarV0 );
    shadeL *= 1.0 - K * ( 1.0 - 0.6 * smoothstep( 150.0, 1200.0, ogCarD1 ) ) * ( 1.0 - ogCarV1 );
  }
  vec3 outgoingLight = diffuseColor.rgb * shadeL;
  if ( vSpin < -0.5 && vSpin > -3.5 ) {   // (a hill's slopes (spin -1): lighter turned towards the sun, darker turned away; level ground as it is)
    vec3 sW = normalize( sunDirW ), wN = normalize( inverseTransformDirection( geometry.normal, viewMatrix ) );
    if ( wN.y < 0.0 ) wN = -wN;
    outgoingLight *= clamp( 1.0 + ${SLOPE_K.toFixed(2)} * ( dot( wN, sW ) - sW.y ), 0.5, 1.35 );
  }
  #if ${car ? 1 : 0}
  // cars: lit by the sun, the sky and a cool rim light, but only ever by scaling the palette colour as a whole (its hue
  // stays the original's), then a neutral lacquer: two broad studio light strips and the rim of the body at glancing
  // angles, kept within what the colour can take without washing out
  {
    vec3 cN = normalize( geometry.normal ), cV = normalize( geometry.viewDir ), wN = normalize( inverseTransformDirection( cN, viewMatrix ) );
    vec3 sunW = normalize( sunDirW ), wV = normalize( cameraPosition - vWPos );
    float lit = ogNdl > 0.02 ? ogShadow : 1.0;
    float hemi = 0.5 + 0.5 * wN.y, key = max( dot( wN, sunW ), 0.0 ) * lit, rim = max( dot( wN, normalize( vec3( -0.6, 0.45, -0.6 ) ) ), 0.0 );
    float spec = vSpin < 0.5 || vSpin > 2.5 ? min( pow( max( dot( reflect( -wV, wN ), sunW ), 0.0 ), 80.0 ) * 0.5 * lit, 0.5 ) : 0.0;
    float li = 0.35 * hemi + 0.55 * key + 0.1 * rim;   // (a face square to the sun: 1, its palette colour as it is)
    vec3 col = diffuseColor.rgb * ( mix( 0.5, 1.0, clamp( li, 0.0, 1.0 ) ) + spec );
    if ( vSpin < 0.5 ) {
      vec3 R = reflect( -cV, cN );
      float s1 = pow( max( dot( R, normalize( vec3( -0.35, 0.75, 0.55 ) ) ), 0.0 ), 70.0 ), s2 = pow( max( dot( R, normalize( vec3( 0.55, 0.45, 0.7 ) ) ), 0.0 ), 110.0 );
      float fr = pow( 1.0 - clamp( dot( cN, cV ), 0.0, 1.0 ), 5.0 );
      col += vec3( 1.0, 0.98, 0.95 ) * ( s1 * 0.55 + s2 * 0.45 + fr * 0.06 );   // (highlights only: the paint itself stays its colour)
    }
    // glass: a car's dark neutral faces up on the car (spin 0.25: its windows, black or the original's grey), darker, with the sky in them
    // (gradient: the sky above, the ground below, soft where they meet: a hard step stood as a line across the LM-002's upright side windows, half black, half grey), a strong sheen at grazing angles and the sun's glint
    { vec3 dc = diffuseColor.rgb; float sat = max( max( dc.r, dc.g ), dc.b ) - min( min( dc.r, dc.g ), dc.b ), lumG = dot( dc, vec3( 0.3, 0.59, 0.11 ) );
      if ( vSpin > 0.1 && vSpin < 0.5 && sat < 0.02 && lumG < 0.12 ) {
        vec3 R = reflect( -cV, cN ), Rw = normalize( inverseTransformDirection( R, viewMatrix ) );
        vec3 env = mix( vec3( 0.07, 0.08, 0.06 ), mix( vec3( 0.62, 0.74, 0.86 ), vec3( 0.2, 0.42, 0.78 ), clamp( Rw.y * 1.6, 0.0, 1.0 ) ), smoothstep( -0.25, 0.25, Rw.y ) );
        float fr = 0.12 + 0.88 * pow( 1.0 - clamp( dot( cN, cV ), 0.0, 1.0 ), 4.0 );
        float glint = pow( max( dot( Rw, sunW ), 0.0 ), 400.0 ) * 3.0 * lit;
        col = dc * 0.55 * mix( 0.5, 1.0, clamp( li, 0.0, 1.0 ) ) + env * fr * 0.55 + vec3( 1.0, 0.97, 0.9 ) * glint;
      } }
    outgoingLight = col;
  }
  #endif
  if ( headP.w > 0.5 ) {   // (night: two beams ahead of the car, flat-lit)
    vec3 L = vWPos - headP.xyz; float dist = length( L ); vec3 Ln = L / max( dist, 1.0 );
    float beam = smoothstep( 0.86, 0.95, dot( Ln, headD ) ) * ( 1.0 - smoothstep( 500.0, 4200.0, dist ) ) * step( 60.0, dist );
    outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.95, 0.8 ) * beam * 2.6;
  }
  outgoingLight = mix( outgoingLight, depthC, ${o.fog === false ? '0.0' : 'depthAmt'} * smoothstep( depthNear, depthFar, length( vWPos - cameraPosition ) ) );   // (none on the sky's things: clouds)
  vec3 _unusedLight = reflectedLight.directDiffuse` : 'vec3 outgoingLight = reflectedLight.directDiffuse')
.replace('#include <color_fragment>', `#include <color_fragment>${car ? '' : paintIn('diffuseColor.rgb')}
  #if ${car ? 0 : 1}
  if (reflOn > 0.5 && abs(vWPos.y - waterY) < 6.0 && (distance(diffuseColor.rgb, waterC) < 0.02 || (diffuseColor.b > diffuseColor.r + 0.25 && diffuseColor.b > diffuseColor.g + 0.05))) {   // (the water colour, or another clear blue lying flat at its level)
    vec3 fn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
    if (abs(fn.y) > 0.97) {
      vec3 V = normalize(cameraPosition - vWPos);
      float fres = reflOn > 1.5 ? 1.0 : 0.05 + 0.13 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
      vec2 ruv = mod(gl_FragCoord.xy, reflRes) / reflRes;
      // (ripples: rings running out from where a car went in, a few waves behind the front, bending the reflection)
      float rip = 0.0;
      for (int ri = 0; ri < 2; ri++) if (ripple[ri].w > 0.5) {
        float d = distance(vWPos.xz, ripple[ri].xy), age = ripple[ri].z, front = 60.0 + age * 300.0;
        float u = (d - front) / 260.0, env = exp(-u * u) * exp(-age * 0.7) * step(d, front + 120.0);
        rip += sin(d * 0.06 - age * 14.0) * env;
      }
      ruv.y += rip * 0.02;
      diffuseColor.rgb *= 1.0 + rip * 0.06;
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tRefl, ruv).rgb * 0.82, fres);   // (the water's own colour stays first)
    }
  }
  #endif
  if (${OG ? 'false' : 'true'} && vSpin > 2.5) { float sp = fract((vSpin - 3.0) * 5.0); diffuseColor.rgb = vec3(0.78, 0.79, 0.82) * (0.5 + 0.5 * smoothstep(0.25, 0.35, sp) * (1.0 - smoothstep(0.65, 0.75, sp))); }   // rim with five spokes
  else if (${OG ? 'false' : 'true'} && vSpin > 0.5) diffuseColor.rgb = vec3(0.035, 0.035, 0.04) * (0.85 + 0.3 * step(0.5, fract(vSpin * 9.0)));   // rubber, the tread turns
  #if ${grain > 0 ? 1 : 0}
  { vec3 c0 = diffuseColor.rgb;
    float mx = max(c0.r, max(c0.g, c0.b)), mn = min(c0.r, min(c0.g, c0.b)), lum = dot(c0, vec3(0.3, 0.59, 0.11));
    float green = clamp((c0.g - max(c0.r, c0.b)) * 6.0, 0.0, 1.0);
    float grey = (1.0 - clamp((mx - mn) * 14.0, 0.0, 1.0)) * (1.0 - smoothstep(0.25, 0.5, lum)) * (1.0 - green);   // asphalt, concrete
    // detail fades out where a pixel covers more than its wavelength (no shimmer in the distance)
    float px = length(fwidth(vWPos));
    float w1 = clamp(1.0 - px * 0.7 * 1.2, 0.0, 1.0), w2 = clamp(1.0 - px * 0.16 * 1.2, 0.0, 1.0), w3 = clamp(1.0 - px * 0.035 * 1.2, 0.0, 1.0);
    // (a detail faded out entirely not worked out at all: in the distance, most of the picture, the finer ones cost nothing)
    float f1 = w1 > 0.0 ? vnoise(vWPos * 0.7) - 0.5 : 0.0, f2 = w2 > 0.0 ? vnoise(vWPos * 0.16) - 0.5 : 0.0, f3 = w3 > 0.0 ? vnoise(vWPos * 0.035) - 0.5 : 0.0, f4 = vnoise(vWPos * 0.008) - 0.5;
    float asph = f1 * 0.12 * w1 + f2 * 0.07 * w2 + f3 * 0.07 * w3 + f4 * 0.06;                       // aggregate, patches, wear
    float stripe = (step(0.5, fract(vWPos.x / 340.0)) - 0.5) * 0.045;                               // mowing stripes along the grid
    float grass = f1 * 0.06 * w1 + f2 * 0.08 * w2 + f3 * 0.09 * w3 + f4 * 0.1 + stripe * w3;
    float other = (f1 * 0.25 * w1 + f2 * 0.25 * w2) * ${grain.toFixed(3)};
    diffuseColor.rgb *= 1.0 + grey * asph + green * grass + (1.0 - grey - green) * other;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.03, 1.0, 0.92), green * smoothstep(0.12, 0.3, f4 + f3 * 0.4));   // drier patches
  }
  #endif
  #if ${patch > 0 ? 1 : 0}
  { float q = vnoise(vWPos * 0.0025) * 0.6 + vnoise(vWPos * 0.011) * 0.4; diffuseColor.rgb *= 1.0 + ${patch.toFixed(3)} * (q - 0.5); }
  #endif`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  #if ${car ? 1 : 0}
  { float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    if (vSpin > 2.5) roughnessFactor = 0.3; else if (vSpin > 0.5) roughnessFactor = 0.88; else if (lum < 0.02) roughnessFactor = 0.08; }   // rims, rubber, glass and black trim
  #endif`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  #if ${car ? 1 : 0}
  if (vSpin > 2.5) metalnessFactor = 0.6; else if (vSpin > 0.5) metalnessFactor = 0.0;
  #endif`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  #if ${car ? 1 : 0} && defined( CLEARCOAT )
  if (vSpin > 0.5) material.clearcoat = 0.0;   // no lacquer on tyres and rims
  #endif`)
        .replace('void main() {', GI_GLSL + `void main() {
  // the original's 4x4 stipple masks: as see-through as the share of their dots, through the multisampled
  // coverage (alpha to coverage: no sorting); without it, the dots themselves
  if (vOne > 0.5) discard;   // (the original's back-face test: one-sided polygons seen from behind)
  float pm = floor(vPat + 0.5), cov = 1.0;
  if (pm < 65535.0) {
    #if ${o.alphaToCoverage || o.transparent ? 1 : 0}
    cov = 0.0; for (int i = 0; i < 16; i++) cov += mod(floor(pm / exp2(float(i))), 2.0); cov /= 16.0;
    if (cov <= 0.0) discard;
    #else
    if (pm < 0.5) discard;   // (no dot pattern: the far-off and sky shapes drawn solid)
    #endif
  } else if (pm > 65538.5) discard; else if (pm > 65535.5 && pm < 65537.5) cov = 0.2;   // (the fence at the map's edge: see leanShader)`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if ( ${OG ? 'false' : 'giOn > 0.5'} ) {
    // (the face's own normal, turned to the camera: flat shading's, from the screen; the volume read a little out from
    // the face, a texel's size, so not from inside what it is on)
    vec3 nW = normalize( inverseTransformDirection( normal, viewMatrix ) );
    vec4 g = giTap( vWPos + nW * giSize / giRes * 1.1 );
    // (the sky a face could see, alone in the open: all of it facing up, half facing sideways; what it sees here, against that)
    float ao = clamp( g.a / max( 0.5 + 0.5 * nW.y, 0.25 ), 0.0, 1.0 );
    reflectedLight.indirectDiffuse *= mix( 1.0, ao * ao * ( 3.0 - 2.0 * ao ), giAmt );
    reflectedLight.directDiffuse *= mix( 1.0, 0.75 + 0.25 * ao, giAmt );   // (a little in the sun too: a corner's contact)
    reflectedLight.indirectDiffuse += g.rgb * diffuseColor.rgb * giBounce * clamp( 0.65 - 0.65 * nW.y, 0.0, 1.0 );
  }`)
        .replace('#include <tonemapping_fragment>', `  #if ${OG ? 1 : 0}
  if ( giOn > 0.5 ) {
    // (the original look: its colour kept, only darker where less of the sky reaches, and tinted by the ground's
    // colour close under a face turned away from the sky)
    vec3 nW = normalize( inverseTransformDirection( normal, viewMatrix ) );
    vec4 g = giTap( vWPos + nW * giSize / giRes * 1.1 );
    float ao = clamp( g.a / max( 0.5 + 0.5 * nW.y, 0.25 ), 0.0, 1.0 );
    // (stronger than the sky alone would make it, as a painter would: open ground as it was, a corner or a wall's
    // foot clearly darker, under a bridge or a roof darkest)
    float k = clamp( ( ao - 0.35 ) / 0.6, 0.0, 1.0 );
    gl_FragColor.rgb *= mix( 1.0, mix( 0.55, 1.0, k * k ), giAmt );
    gl_FragColor.rgb += g.rgb * diffuseColor.rgb * giBounce * 0.5 * clamp( 0.65 - 0.65 * nW.y, 0.0, 1.0 );
    if ( giDbg > 0.5 ) gl_FragColor.rgb = giDbg > 2.5 ? vec3( g.a ) : giDbg > 1.5 ? g.rgb : vec3( ao );
    if ( giDbg > 6.5 ) gl_FragColor.rgb = vec3( giTiles.x / 8.0, giRes.x / 384.0, giRes.y / 32.0 ); else
    if ( giDbg > 5.5 ) { gl_FragColor.rgb = clamp( ( vWPos + nW * giSize / giRes * 1.1 - giMin ) / giSize, 0.0, 1.0 ); gl_FragColor.g *= 10.0; } else
    if ( giDbg > 3.5 ) gl_FragColor.rgb = giDbg > 4.5 ? vec3( texture2D( tGI, gl_FragCoord.xy / vec2( 1280.0, 720.0 ) ).a ) : fract( ( vWPos - giMin ) / giSize * 4.0 );   // (?gidebug: 1 the share of sky against the open, 2 the ground's colour, 3 the raw share)
  }
  #endif
  if (underRoof()) gl_FragColor.rgb = diffuseColor.rgb * 0.55;
#include <tonemapping_fragment>`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= cov < 1.0 ? min(1.0, cov * 1.1) : 1.0;')   // (as see-through as the share of dots, a little more, at every distance: it was solid up close); solid close by: the deck you drive on is not a window)
        .replace('#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>\n#if defined( USE_LOGDEPTHBUF ) && defined( USE_LOGDEPTHBUF_EXT )\n{ float d0 = gl_FragDepthEXT, rk = floor((vRank + 0.5) / ${RANKS}.0), ti = vRank - rk * ${RANKS}.0; gl_FragDepthEXT = vSpin > 0.5 ? d0 : d0 - rk * (0.6 * min(fwidth(d0), 1e-4) + 1e-5) - ti * ${TIE_D}; }\n#endif`);   // (decals over their base by the surface's own depth slope: nothing farther off shows through what is in front)
      if (lean) { sh.uniforms.lookWater = LOOK.water; sh.uniforms.lookT = LOOK.t; sh.uniforms.lookPan = LOOK.pan; Object.assign(sh.uniforms, root.StuntsLight.U); leanShader(sh, car, refl, o); }
    };
    if (lean) root.StuntsLight.use(() => { m.needsUpdate = true; }, m);   // (its values are there either way: three.js keeps the shader of before, but one set of values for both)
    if (lean && !refl) m.userData.refl = modernMaterial(Object.assign({}, o, { refl: true }), grain, patch, car);   // (the same, cut at the water's level: only for its mirror image, see reflect)
    return m;
  }

  // The original look's own shader (ENV.LEAN; ?fullshader: the renderer's standard one, patched, as before). The look is the
  // palette's colour, flat, darker in a sun shadow and paler far off, but every pixel of it went through a material made for
  // film (roughness, reflections, a light at a time), worked out and thrown away: 1700 lines for what follows. As the game
  // did it in 1990: what is the same all over a face is worked out once for the face (its turn to the sun, a slope's shade,
  // how see-through it is), and a pixel does only what differs from its neighbour's, the shadow's edge and the distance's haze,
  // and those only where there are any. And nothing in it leaves a pixel out (discard): with that, the graphics chip can't
  // skip what is hidden behind what it has drawn. The pictures are the same but for a rounding here and there.
  // (the lights' shadow maps in the order they are made, initModern: 0 the sun's, 1 and 2 the cars', 3 the near one)
  // (LIT: the light by the hour, hires-light.js, there only while an hour is chosen. Its parts stand beside the old ones, liOn telling
  // which counts (none of it in the menus' pictures); without it every text here is as it was)
  let LIT = null; root.StuntsLight.use(l => { LIT = l; });
  // The fence at the map's edge (its faces known by their pattern, FENCE + 0 the netting, 1 its darker top leaning in, 2 a post,
  // 3 its shadow: hires-view.js, fence()). Netting, as the original's dots have it: wires crossing, each pixel as see-through as the
  // share of it they leave open, worked out exactly (no dots, no picture of it, nothing to flicker), so close by they are wires and
  // further off an even veil, thinner still with the distance (the original draws no fence beyond some three tiles). Its shadow: the
  // same netting laid down on the grass along the sun's way, as dark as the sun's share of the light there
  const FENCE = 65536, NET_V = `
  vec3 fnP = transformed;
  if ( pat > ${FENCE + 2}.5 ) { vec3 s = sunDirW;
    #ifdef USE_INSTANCING
    s = s * mat3( instanceMatrix );
    #endif
    transformed -= s * ( ( transformed.y - 0.6 ) / max( s.y, 0.02 ) ); }
  else if ( pat > ${FENCE + 1}.5 ) { vec4 c4 = vec4( position - lofs, 1.0 );   // (a post: never under a pixel wide, fainter instead)
    #ifdef USE_INSTANCING
    c4 = instanceMatrix * c4;
    #endif
    fnP.x = max( 1.0, - ( modelViewMatrix * c4 ).z / ( zVp.y * projectionMatrix[ 1 ][ 1 ] ) / lw ); transformed = position + lofs * ( fnP.x - 1.0 ); }
  #include <project_vertex>`, NET_F = `
uniform vec2 lookPan;
float netHalf( float t, float w ) { return floor( t ) * w + min( fract( t ), w ); }
float netWire( float x, float w, float f ) { f = max( f, 0.004 ); return mix( clamp( ( netHalf( x + 0.5 * f, w ) - netHalf( x - 0.5 * f, w ) ) / f, 0.0, 1.0 ), w, smoothstep( 0.45, 0.9, f ) ); }
// (u along the fence, v up it, fu and fv a pixel's share of each: the netting between its two edge wires, three wires on the arms above (arms))
float net( float u, float v, float fu, float fv, bool arms ) {
  if ( arms ) return netWire( ( v - 52.0 ) / 5.0, 0.2, fv / 3.0 );
  vec2 q = vec2( u + v, u - v ) / 11.0; float f = ( fu + fv ) / 11.0;
  return 1.0 - ( 1.0 - netWire( q.x, 0.1, f ) ) * ( 1.0 - netWire( q.y, 0.1, f ) ) * ( 1.0 - netWire( v / 47.0, 0.0213, fv / 47.0 ) ); }`;
  function leanShader(sh, car, refl, o) {
    const solid = !(o.alphaToCoverage || o.transparent), haze = o.fog !== false;
    let v = sh.vertexShader;
    v = v.replace('#include <common>', '#include <common>\nflat varying vec3 vFace; flat varying float vCov;' + (LIT ? LIT.VERT + (car ? '' : ' varying vec3 vLean;') : ''))
      .replace('#include <clipping_planes_pars_vertex>', '').replace('#include <clipping_planes_vertex>', '')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
  {
    vec3 fN = transformedNormal / max( length( transformedNormal ), 1e-9 ); if ( dot( fN, mvPosition.xyz ) > 0.0 ) fN = -fN;   // (towards the eye, whichever way the face is wound)
    vec3 fW = inverseTransformDirection( fN, viewMatrix ), sW = normalize( sunDirW );
    vFace = vec3( dot( fN, ( viewMatrix * vec4( sW, 0.0 ) ).xyz ), 1.0, abs( fW.y ) );
    if ( spin < -0.5 && spin > -3.5 ) { if ( fW.y < 0.0 ) fW = -fW; vFace.y = clamp( 1.0 + ${SLOPE_K.toFixed(2)} * ( dot( fW, sW ) - sW.y ), 0.5, 1.35 ); }   // (a hill's slopes: lighter turned towards the sun, darker turned away)
    ${solid ? '' : `bool fenAx = abs( fW.x ) > abs( fW.z ); if ( pat > ${FENCE + 2}.5 ) { fN = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz; vFace = vec3( sW.y, 1.0, 1.0 ); }
    `}${LIT ? (car ? '' : 'vLean = dot( normal, normal ) > 2.0 ? inverseTransformDirection( transformedNormal, viewMatrix ) : vec3( 0.0 );\n    ') + LIT.VMAIN(car) + '\n    ' : ''}float pm = floor( pat + 0.5 ); vCov = 1.0;
    ${solid ? 'if ( pm < 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );' : `if ( pm < 65535.0 ) { float n = 0.0; for ( int i = 0; i < 16; i ++ ) n += mod( floor( pm / exp2( float( i ) ) ), 2.0 ); n /= 16.0; if ( n <= 0.0 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); vCov = n < 1.0 ? min( 1.0, n * 1.1 ) : 1.0; }   // (the stipple mask: as see-through as the share of its dots)
    else if ( pm > 65535.5 ) {
      float fd = distance( vWPos, cameraPosition ), a = pm - ${FENCE}.0;
      if ( a > 1.5 && a < 2.5 ) vCov = 1.0 - sqrt( max( 0.0, 1.0 - mix( 1.0, 0.4, smoothstep( 1500.0, 12000.0, fd ) ) / fnP.x ) );   // (its near and its far side both show)
      else { vCov = 2.0 + min( a, 2.0 ) + ( fenAx ? 0.5 : 0.0 ); if ( a > 2.5 ) { ${refl ? 'gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );' : `
        #ifndef USE_SHADOWMAP
        gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );   // (shadows off: nor the fence's)
        #endif
        vec4 p4 = vec4( fnP, 1.0 );
        #ifdef USE_INSTANCING
        p4 = instanceMatrix * p4;
        #endif
        vWPos = ( modelMatrix * p4 ).xyz;`} } }
    }`}
  }${car ? '' : `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 2
  // (a car's shadow on anything but a car: looked up right where the point is. The offsets that keep a face from shading itself
  // (along its normal, and shadowBias) are for the car alone, only cars being in these maps: on the road they left out what is under some
  // 2.6 units over it, a strip of light between each wheel and its shadow, and the car seemed to float)
  vDirectionalShadowCoord[ 1 ] = directionalShadowMatrix[ 1 ] * worldPosition; vDirectionalShadowCoord[ 2 ] = directionalShadowMatrix[ 2 ] * worldPosition;
#endif`}`);
    if (!solid) v = v.replace('#include <project_vertex>', NET_V);
    sh.vertexShader = v;
    if (o.colorWrite === false) { sh.fragmentShader = `varying vec3 vWPos; uniform float waterY;\nvoid main() {${refl ? ' if ( vWPos.y < waterY ) discard;' : ''} gl_FragColor = vec4( 1.0 ); }`; return; }
    const hard = (i, c, b = ` + directionalLightShadows[ ${i} ].shadowBias`, map = `directionalShadowMap[ ${i} ]`, k = i === 0 ? 'kF' : i === 3 ? 'kN' : 'kC') => `smoothstep( ${LIT ? `0.5 - ${k}, 0.5 + ${k}` : '0.42, 0.58'}, ${`( ${c}.z${b} > 1.0 ? 1.0 : textureLod( ${map}, vec3( ${c}.xy, ${c}.z${b} ), 0.0 ) )`} )`;
    // (a car's shadow: how far along the sun's ray the car is, for its shadow a little lighter the higher it flies; only the
    // taps that see the car count, so the edge doesn't come out darker than the middle)
    const carS = (i, raw) => `
      { vec3 c = vDirectionalShadowCoord[ ${i} ].xyz; float e = max( abs( c.x - 0.5 ), abs( c.y - 0.5 ) ) * 2.0;
        if ( e < 1.0 ) {
          float s = ${car ? hard(i, 'c') : hard(i, 'c', '')}; s = mix( mix( s, 1.0, smoothstep( 0.8, 0.98, e ) ), 1.0, far ); lit = min( lit, s );
          if ( s < 0.999${LIT ? ' && liOn < 0.5' : ''} ) {
            vec2 tx = 1.5 / directionalLightShadows[ ${i} ].shadowMapSize; float lim = c.z - 0.0004, d0 = unpackRGBAToDepth( textureLod( ${raw}, c.xy, 0.0 ) ), sum = 0.0, n = 0.0, d;
            if ( d0 < lim ) { sum += d0; n += 1.0; }
            d = unpackRGBAToDepth( textureLod( ${raw}, c.xy + vec2( tx.x, 0.0 ), 0.0 ) ); if ( d < lim ) { sum += d; n += 1.0; }
            d = unpackRGBAToDepth( textureLod( ${raw}, c.xy - vec2( tx.x, 0.0 ), 0.0 ) ); if ( d < lim ) { sum += d; n += 1.0; }
            d = unpackRGBAToDepth( textureLod( ${raw}, c.xy + vec2( 0.0, tx.y ), 0.0 ) ); if ( d < lim ) { sum += d; n += 1.0; }
            d = unpackRGBAToDepth( textureLod( ${raw}, c.xy - vec2( 0.0, tx.y ), 0.0 ) ); if ( d < lim ) { sum += d; n += 1.0; }
            float h = max( 0.0, c.z - ( n > 0.0 ? sum / n : d0 ) ) * shRange;
            shade *= 1.0 - K * ( 1.0 - 0.6 * smoothstep( 150.0, 1200.0, h ) ) * ( 1.0 - s );
          } } }`;
    sh.fragmentShader = `precision highp sampler2DShadow;
#include <common>
#include <packing>
uniform vec3 diffuse; uniform float opacity;
#ifdef USE_COLOR
varying vec3 vColor;
#endif
flat varying vec3 vFace; flat varying float vCov; varying vec3 vWPos; varying float vSpin;
#ifdef USE_SHADOWMAP
uniform bool receiveShadow;
uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ]; varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
struct DirectionalLightShadow { float shadowBias; float shadowNormalBias; float shadowRadius; vec2 shadowMapSize; };
uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
uniform float shRange; uniform vec2 shFade; uniform sampler2D shRawC0; uniform sampler2D shRawC1;
#endif
uniform sampler2D tRefl; uniform float reflOn; uniform vec3 waterC; uniform vec2 reflRes; uniform float waterY; uniform vec4 ripple[ 2 ];
uniform vec3 depthC; uniform float depthNear; uniform float depthFar; uniform float depthAmt;
uniform vec4 roofU; uniform vec4 roofA[ ${NROOF} ]; uniform float roofLo[ ${NROOF} ]; uniform vec4 headP; uniform vec3 headD; uniform vec3 sunDirW;
uniform float lookWater; uniform float lookT;${LIT ? LIT.FRAG + (car ? '' : '\nvarying vec3 vLean;') + (refl && LIT.MIRRORU || '') : ''}
${car ? 'varying vec3 vNormal; varying vec3 vViewPosition;' : ''}${solid ? '' : NET_F}
void main() {
  ${refl ? 'if ( vWPos.y < waterY ) discard;   // (the water\'s mirror image: nothing from under it)' : ''}
  vec3 base = diffuse;
#ifdef USE_COLOR
  base *= vColor;
#endif${car ? '' : paintIn('base')}
  float dist = distance( vWPos, cameraPosition );${solid ? '' : `
  float cov = vCov;
  { float k = floor( vCov ), u = vCov - k > 0.25 ? vWPos.z : vWPos.x, y = vWPos.y, fu = fwidth( u ), fv = fwidth( y );
    if ( k > 1.5 ) {   // (the fence. soft: its shadow's edges, softer the further from what casts it. lookPan: driving along it the wires run into a veil, as they do for the eye, and don't seem to stand still or go backwards)
      float soft = k > 3.5 ? 0.012 * y / max( sunDirW.y, 0.02 ) : 0.0; fu += soft + 0.7 * ( vCov - k > 0.25 ? lookPan.y : lookPan.x ); fv += soft;
      cov = net( u, y < 48.0 ? y : 48.0 + ( y - 48.0 ) * 1.667, fu, fv, k > 3.5 ? y > 48.0 : k > 2.5 ) * mix( 1.0, 0.4, smoothstep( 1500.0, 12000.0, dist ) );
      if ( k > 3.5 ) cov = max( cov, netWire( ( u + 129.25 ) / 256.0, 0.0098, fu / 256.0 ) ) * smoothstep( 0.0, max( soft, 1.0 ), 57.0 - y );   // (the posts' too)
      if ( cov < 0.004 ) discard;   // (between the wires: nothing to light)
    } }`}${LIT ? '\n  bool wat = false; float rf = 0.0; vec3 watC = base; vec2 watUv = vec2( 0.0 ), watN = vec2( 0.0 ); liN = vNw;' : ''}${LIT && !car ? `
  // (a banked road's faces lean each a little otherwise: by its own way each was a triangle of another shade. Lit as the one road they make up, vLean: hires-geom.js, leaning)
  vec3 liE = vSky; float nl = vFace.x; if ( liOn > 0.5 && dot( vLean, vLean ) > 0.1 ) { liN = normalize( vLean ); liE = skyLight( liN ); nl = dot( liN, liDir ); liLean = 1.0 - liN.y; }` : ''}
  ${car ? '' : `${LIT ? 'bool mir = reflOn > 0.5 && abs( vWPos.y - waterY ) < 6.0; if ( ( mir || liOn > 0.5 && distance( base, waterC ) < 0.02 )' : 'if ( reflOn > 0.5 && abs( vWPos.y - waterY ) < 6.0'} && vFace.z > 0.97 && ( distance( base, waterC ) < 0.02 || ( base.b > base.r + 0.25 && base.b > base.g + 0.05 ) ) ) {   // (the water colour, or another clear blue lying flat at its level)
    float up = ( cameraPosition.y - vWPos.y ) / dist, fres = reflOn > 1.5 ? 1.0 : 0.05 + 0.13 * pow( 1.0 - clamp( up, 0.0, 1.0 ), 3.0 ), rip = 0.0;
    vec2 ruv = mod( gl_FragCoord.xy, reflRes ) / reflRes${LIT ? ', ruv0 = ruv' : ''};   // (mod: in 3D side by side the right eye's half as the left one's)
    // (ripples: rings running out from where a car went in, a few waves behind the front, bending the reflection)
    for ( int ri = 0; ri < 2; ri ++ ) if ( ripple[ ri ].w > 0.5 ) {
      float d = distance( vWPos.xz, ripple[ ri ].xy ), age = ripple[ ri ].z, front = 60.0 + age * 300.0, u = ( d - front ) / 260.0;
      rip += sin( d * 0.06 - age * 14.0 ) * exp( -u * u ) * exp( -age * 0.7 ) * step( d, front + 120.0 );
    }
    ruv.y += rip * 0.02; base *= 1.0 + rip * 0.06;
    // (moving water: slow waves along and across, bending the mirror image, less the further off)
    if ( lookWater > 0.0 ) {
      vec2 q = vWPos.xz; float near = lookWater / ( 1.0 + dist * 0.0006 ), a = sin( q.x * 0.021 + lookT * 1.1 ) + sin( q.y * 0.027 - lookT * 0.9 + q.x * 0.008 ), b = sin( ( q.x + q.y ) * 0.013 + lookT * 0.7 );
      ruv += vec2( a, a + b ) * 0.0035 * near; base *= 1.0 + 0.05 * near * ( a + b );
    }
    ${LIT ? `if ( liOn > 0.5 ) { wat = true; watC = base; watUv = mir ? ruv : vec2( -9.0 ); watN = ( ruv - ruv0 ) * 3.0; } else base = mix( base, sRGBToLinear( textureLod( tRefl, ruv, 0.0 ) ).rgb * 0.82, fres );` : `base = mix( base, textureLod( tRefl, ruv, 0.0 ).rgb * 0.82, fres );`}   // (the water's own colour stays first)
  }`}
  // (under a tunnel's roof: the same shade all over. First the box round all the near ones, then each, nearest first, the empty ones last. Below nought: a solid tunnel, no shade, only its lamps' light, not on its top. Little of it, in both kinds of tunnel: with more the road in there shone at night while the road outside was dark. The land at a round one's foot is none of it)
  bool roof = false;
  if ( vWPos.x > roofU.x && vWPos.x < roofU.z && vWPos.z > roofU.y && vWPos.z < roofU.w )
    for ( int i = 0; i < ${NROOF}; i ++ ) { vec4 a = roofA[ i ]; if ( a.x > a.z ) break; if ( vWPos.x > a.x && vWPos.x < a.z && vWPos.z > a.y && vWPos.z < a.w && vWPos.y < ${LIT ? 'abs( roofLo[ i ] )' : 'roofLo[ i ]'} ) { ${LIT ? 'roof = roofLo[ i ] > 0.0; ' + (LIT.U.weG ? 'if ( roof && distance( base, weG ) < 0.02 ) { roof = false; break; } ' : '') + 'rf = ! roof && vNw.y > 0.5 && vWPos.y > -roofLo[ i ] - 20.0 ? 0.0 : 0.14; ' : 'roof = true; '}break; } }
  vec3 col;${solid ? '' : ' float sunIn = 1.0;'}
  if ( roof ) col = base * ${LIT ? '( liOn > 0.5 ? ' + LIT.ROOF + ' : vec3( 0.55 ) )' : '0.55'};
  else {
    float shade = 1.0, lit = 1.0;
    ${car ? 'vec3 cN = normalize( vNormal ) * ( ' + (refl && LIT && LIT.MIRROR ? '! ' : '') + 'gl_FrontFacing ? 1.0 : -1.0 ), sunW = normalize( sunDirW ); float turn = dot( cN, ( viewMatrix * vec4( sunW, 0.0 ) ).xyz );' : `float turn = ${LIT ? 'nl' : 'vFace.x'};`}
#ifdef USE_SHADOWMAP
    float far = smoothstep( shFade.x, shFade.y, dist );   // (the shadows fade out far off, before their maps end)
    if ( receiveShadow && turn > ${LIT ? '( liOn > 0.5 ? 0.0 : 0.02 )' : '0.02'} && far < 1.0 ) {
      // (every shadow the same shade, a car's as the scenery's, darker again where they overlap; the scenery's from the near map
      // close by, the sun's further off, mixed across the near map's edge: each read only where it counts)
      const float K = ${OG_SHADOW.toFixed(3)};${LIT ? LIT.SHADE(car) : ''}
      vec3 n = vDirectionalShadowCoord[ 3 ].xyz, g = vDirectionalShadowCoord[ 0 ].xyz;
      float eN = max( abs( n.x - 0.5 ), abs( n.y - 0.5 ) ) * 2.0, w = eN >= 1.0 ? 1.0 : smoothstep( 0.7, 0.92, eN ), sN = 1.0, sS = 1.0;
      if ( w < 1.0 ) sN = mix( ${hard(3, 'n')}, 1.0, far );
      if ( w > 0.0 ) { float eS = max( abs( g.x - 0.5 ), abs( g.y - 0.5 ) ) * 2.0; if ( eS < 1.0 ) ${LIT ? `{ if ( th < 1.0 ) sS = ${hard(0, 'g')}; if ( th > 0.0 ) sS = mix( sS, ${hard(0, 'g', undefined, 'tThin')}, th ); sS = mix( mix( sS, 1.0, liOn > 0.5 ? 0.0 : smoothstep( 0.8, 0.98, eS ) ), 1.0, far ); }` : `sS = mix( mix( ${hard(0, 'g')}, 1.0, smoothstep( 0.8, 0.98, eS ) ), 1.0, far );`} }
      lit = mix( sN, sS, w ); shade = 1.0 - K * ( 1.0 - lit );${carS(1, 'shRawC0')}${carS(2, 'shRawC1')}
    }
#endif
    ${solid ? '' : 'sunIn = lit;\n    if ( vCov <= 3.5 ) {   // (the fence\'s shadow needs no colour of its own, only the sun\'s share)\n    '}${LIT ? `if ( liOn > 0.5 ) {
      ${car ? LIT.CAR : `if ( wat ) ${LIT.WATER} else col = liMatte( base, liN, ( cameraPosition - vWPos ) / dist, liE * liUnder( vWPos ) * ( rf > 0.0 && liLamps < 2.0 ? 0.35 : 1.0 ), nl, lit );`}   // (at dusk a third of the sky's light in a square tunnel: its red walls took all of it, and glowed pink)
    } else {
    ` : ''}col = base * shade * vFace.y;
    ${car ? CAR_GLSL : ''}${LIT ? '}' : ''}
    if ( headP.w > 0.5 ) {   // (night: two beams ahead of the car, flat-lit)
      vec3 L = vWPos - headP.xyz; float hd = length( L ); vec3 Ln = L / max( hd, 1.0 );
      col += base * vec3( 1.0, 0.95, 0.8 ) * smoothstep( 0.86, 0.95, dot( Ln, headD ) ) * ( 1.0 - smoothstep( 500.0, 4200.0, hd ) ) * step( 60.0, hd ) * 2.6;
    }
${solid ? '' : '    }\n'}  }
  // (the distance's haze and the fog, over what is under a roof too: a tunnel's inside stood clear and dark in the thickest fog)
  ${haze && !solid ? 'if ( vCov <= 3.5 ) { ' : ''}${LIT && haze ? 'if ( liOn > 0.5 ) { ' + LIT.HAZE + ' } else ' : ''}${haze ? 'if ( dist > depthNear ) col = mix( col, depthC, depthAmt * smoothstep( depthNear, depthFar, dist ) );' : ''}${haze && !solid ? ' }' : ''}
  ${LIT ? 'if ( liOn > 0.5' + (solid ? '' : ' && vCov <= 3.5') + ' ) { if ( liLamps > 0.0 || vWin > 3.5 ) col = liNight( col, wat ? base * 0.3 : base, vWPos, rf ); col = liTone( col ); }\n  ' : ''}${solid ? '' : `if ( vCov > 3.5 ) {   // (the fence's shadow: as dark as the sun's share of the light on the grass)
    col = vec3( 0.0 ); float s = ${OG_SHADOW.toFixed(3)};${LIT ? ' if ( liOn > 0.5 ) { vec3 d = liSun * liDir.y; s = dot( d, vec3( 0.3, 0.6, 0.1 ) ) / dot( d + skyLight( vec3( 0.0, 1.0, 0.0 ) ), vec3( 0.3, 0.6, 0.1 ) ); }' : ''}
    cov = 1.0 - pow( max( 0.0, 1.0 - s * sunIn * cov ), 0.4545 ); }
  `}gl_FragColor = linearToOutputTexel( vec4( col, opacity * ${solid ? 'vCov' : 'cov'} ) );${refl && LIT && LIT.MIRROR ? LIT.MIRROR(solid, car) : ''}
}`;
  }
  // cars: lit by the sun, the sky and a cool rim light, but only ever by scaling the palette colour as a whole (its hue stays
  // the original's), then a neutral lacquer: two broad studio light strips and the rim of the body at glancing angles; and
  // glass, dark with the sky in it. (The same sums as in modernMaterial above)
  const CAR_GLSL = `{
      vec3 cV = normalize( vViewPosition ), wN = normalize( inverseTransformDirection( cN, viewMatrix ) ), wV = ( cameraPosition - vWPos ) / dist;
      float hemi = 0.5 + 0.5 * wN.y, key = max( dot( wN, sunW ), 0.0 ) * lit, rim = max( dot( wN, normalize( vec3( -0.6, 0.45, -0.6 ) ) ), 0.0 );
      float spec = vSpin < 0.5 || vSpin > 2.5 ? min( pow( max( dot( reflect( -wV, wN ), sunW ), 0.0 ), 80.0 ) * 0.5 * lit, 0.5 ) : 0.0;
      float li = clamp( 0.35 * hemi + 0.55 * key + 0.1 * rim, 0.0, 1.0 );
      col = base * ( mix( 0.5, 1.0, li ) + spec );
      if ( vSpin < 0.5 ) {
        vec3 R = reflect( -cV, cN ); float fc = 1.0 - clamp( dot( cN, cV ), 0.0, 1.0 );
        float s1 = pow( max( dot( R, normalize( vec3( -0.35, 0.75, 0.55 ) ) ), 0.0 ), 70.0 ), s2 = pow( max( dot( R, normalize( vec3( 0.55, 0.45, 0.7 ) ) ), 0.0 ), 110.0 );
        col += vec3( 1.0, 0.98, 0.95 ) * ( s1 * 0.55 + s2 * 0.45 + pow( fc, 5.0 ) * 0.06 );   // (highlights only: the paint itself stays its colour)
        float sat = max( max( base.r, base.g ), base.b ) - min( min( base.r, base.g ), base.b ), lum = dot( base, vec3( 0.3, 0.59, 0.11 ) );
        if ( vSpin > 0.1 && sat < 0.02 && lum < 0.12 ) {
          vec3 Rw = normalize( inverseTransformDirection( R, viewMatrix ) );
          vec3 env = mix( vec3( 0.07, 0.08, 0.06 ), mix( vec3( 0.62, 0.74, 0.86 ), vec3( 0.2, 0.42, 0.78 ), clamp( Rw.y * 1.6, 0.0, 1.0 ) ), smoothstep( -0.25, 0.25, Rw.y ) );
          col = base * 0.55 * mix( 0.5, 1.0, li ) + env * ( 0.12 + 0.88 * pow( fc, 4.0 ) ) * 0.55 + vec3( 1.0, 0.97, 0.9 ) * pow( max( dot( Rw, sunW ), 0.0 ), 400.0 ) * 3.0 * lit;
        } }
    }`;
  root.StuntsMaterial = env => { ENV = env; ({ OG, GI_U, SH_RAW, SUN_DIR, ROOF, LINE_PX, CAR_P, HEAD, RIPPLE, CARPIC, SH_RANGE, SH_FADE, REFL, DEPTH, CARENV, ZVP, ZBIAS, ZSLICE, ONE_FRONT, NOCULL, shHw, NROOF, OG_SHADOW, SLOPE_K, GI_GLSL, RANKS, TIE_D, LOOK } = env); return modernMaterial; };   // (SH_HW read from env each time: it is set after the page starts)
})(window);
