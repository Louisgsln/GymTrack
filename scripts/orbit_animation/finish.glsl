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
uniform sampler2D joints;
uniform float span;
uniform vec4 contacts[32];
uniform int count, views;
in vec2 uv;
out vec4 color;
void main(){
    vec2 aspect=vec2(1.777778,1.);
    float d=texture(depth,uv).r;
    vec3 c=texture(scene,uv).rgb;
    if (d>=.9999) {
        // Night cyclorama with a broad cool strip behind each athlete.
        vec2 p=vec2(fract(uv.x*float(views))-.5,uv.y);
        float sky=exp(-dot(p-vec2(0.,.48),p-vec2(0.,.48))*4.);
        float floorLight=exp(-39.*pow(abs(p.y-.105),2.)-5.*p.x*p.x);
        c=vec3(.0235,.102,.165)+sky*vec3(.045,.127,.154);
        c+=floorLight*vec3(.105,.207,.228);
        for(int i=0;i<count;i++){
            vec4 pin=contacts[i];
            vec2 delta=(uv-pin.xy)*aspect * vec2(1.,3.) / pin.z;
            float r=dot(delta,delta);
            if(r<6.) c*=1.-min(.77,pin.w*.78)*exp(-r);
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
        // Blend surface lighting only where adjacent skin patches meet.
        // Depth, material and target masks protect fingers, tools, clothes
        // and muscle colour from spilling across a joint.
        float part=texture(joints,uv).r;
        float seam=0.;
        if(part>.01) {
            float tint=texture(scene,uv).a;
            vec3 sum=c;
            float total=1.;
            for(int j=0;j<20;j++) {
                float radius=.3+.108*float(j);
                vec2 at=uv+stepv*radius/span;
                float samplePart=texture(joints,at).r;
                float dz=abs(texture(depth,at).r-d)*1400.;
                vec4 neighbor=texture(scene,at);
                float sameMaterial=1.-abs(step(.35,part)-step(.35,samplePart));
                float w=sameMaterial*step(.01,samplePart)*(1.-smoothstep(.76,3.8,dz));
                w*=(1.-smoothstep(.08,.72,abs(tint-neighbor.a)))*(1.-.24*radius);
                seam+=w*step(.02,abs(part-samplePart));
                sum+=neighbor.rgb*w;
                total+=w;
                stepv=mat2(-.73737,-1.2008,.38,-.73737)*stepv;
            }
            seam=smoothstep(.04,3.,seam);
            c=mix(c,sum/total,.88*seam);
        }
        c*=1.-sh*mix(.035,.013,seam);
    }
    color=vec4(c,1.);
}
