// Vertex
#version 330
out vec2 uv;
void main(){
    uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}
// Fragment
#version 330
uniform sampler2D scene;
uniform sampler2D depth;
uniform float span;
uniform vec4 contacts[32];
uniform int count;
in vec2 uv;
out vec4 color;
void main(){
    vec2 aspect=vec2(1.777778,1.);
    float d=texture(depth,uv).r;
    vec3 c=texture(scene,uv).rgb;
    if (d>=.9999) {
        c=mix(vec3(.92,.948,.992),vec3(.801,.855,.94),smoothstep(.08,1.18,uv.y));
        c+=.015-.035*pow(uv.x*2.-1.,2.);
        for(int i=0;i<count;i++){
            vec4 pin=contacts[i];
            vec2 delta=(uv-pin.xy)*aspect * vec2(1.,3.) / pin.z;
            float r=dot(delta,delta);
            if(r<6.) c-=vec3(.2,.19,.158)*pin.w*exp(-r);
        }
    } else {
        vec2 stepv=vec2(.584,.812)/aspect;
        float sh=0.;
        for(int i=0;i<14;i++){
            float r=.75+float(i)*.45;
            vec2 off=stepv * r / span;
            float delta=(d-texture(depth,uv+off).r)*1400.;
            sh+=smoothstep(.55,r*1.35,delta)*(1.-smoothstep(5.,22.,delta));
            stepv=mat2(-.73737,-1.2008,.38,-.73737)*stepv;
        }
        c*=1.-sh*.026;
    }
    color=vec4(c,1.);
}
