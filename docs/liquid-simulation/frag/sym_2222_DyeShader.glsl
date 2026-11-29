precision highp float;
precision highp sampler2D;

varying vec2 vUv;
uniform sampler2D uTarget;

void main () {

    vec2 p = vUv;
    //float s = 2.;
    //float a = 0.5/s;
    p -= vec2(0.25, 0.25);
    p *= 2.;
    p -= floor(p);
    float f = 1.;
        
    if(p.x > 0.5) {
      f = -1.;
      p = vec2(1.,1.) - p;
    } 

    p *= 0.5;
    p += vec2(0.25, 0.25);

    gl_FragColor = texture2D(uTarget, p);
    
}
