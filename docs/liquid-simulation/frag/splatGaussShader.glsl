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
    
    float splat = exp(-dot(p, p) / radius);
        
    gl_FragColor = splat*color;
    
}
