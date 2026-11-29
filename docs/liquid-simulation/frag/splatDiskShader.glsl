precision highp float;
precision highp sampler2D;

varying vec2 vUv;
uniform float aspectRatio;
uniform vec4 color;
uniform vec2 point;
uniform float radius;


void main () {
    vec2 p = vUv - point.xy;
    p.x *= aspectRatio;
    float dd = dot(p, p);
    
    float splat = (1.-smoothstep(radius-0.001, radius*1.001, dd));
        
    gl_FragColor = splat*color;

}
