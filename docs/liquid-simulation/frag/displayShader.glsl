precision highp float;
precision highp sampler2D;

varying vec2 vUv;
varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;
uniform sampler2D uTexture;
uniform sampler2D uBloom;
uniform sampler2D uSunrays;
uniform sampler2D uDithering;
uniform vec2 ditherScale;
uniform vec2 texelSize;

#define M_PI 3.1415926535897932384626433832795

void main () {
    //vec3 c = texture2D(uTexture, vUv).rgb;
    vec4 c = texture2D(uTexture, vUv);

    //float a = max(c.r, max(c.g, c.b));
    //if(a > 1.) c.rgb = c.rgb/a;
    //c.a = min(1., c.a);
    //c = c*(1. - cos(a*2.*M_PI))*0.5;
    
    gl_FragColor = c;
    //gl_FragColor = vec4(c, a);
}
