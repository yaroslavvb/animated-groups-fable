precision highp float;
precision highp sampler2D;

varying vec2 vUv;
uniform float aspectRatio;
uniform vec4 color;
uniform vec2 point;
uniform float radius;
uniform float ringAspect;


void main () {
  
    vec2 p = vUv - point.xy;
    p.x *= aspectRatio;
    float dd = dot(p, p);
    float rad1 = ringAspect*radius;

    float splat = (1.-smoothstep(radius, radius*1.05, dd))*smoothstep(rad1, rad1*1.05, dd);
        
    
    gl_FragColor = splat*color;
    
}
