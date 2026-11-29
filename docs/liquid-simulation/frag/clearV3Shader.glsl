precision mediump float;
precision mediump sampler2D;

varying highp vec2 vUv;
//uniform sampler2D uTexture;
uniform vec3 value;

void main () {
    gl_FragColor = vec4(value, 1);
}
