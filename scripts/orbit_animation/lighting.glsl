// Vertex
#version 330
in vec3 pos;
in vec3 normal;
in vec3 origin, ax, ay, az, paint;
in vec4 detail;
in float surface;
uniform mat4 camera;
uniform mat3 orient;
out vec3 local, n, base;
out float shine, activity;

flat out int region, kind;

// Skinning is handled by skin.glsl. Props, hands, shoes and clothing
// only need a rigid transform here.
void main() {
    vec3 p=pos;
    vec3 N=normal;
    vec3 world=origin+mat3(ax,ay,az)*p;
    gl_Position=camera*vec4(world,1.);
    n=orient * (mat3(ax/dot(ax,ax),ay/dot(ay,ay),az/dot(az,az))*N);
    base=paint;
    local=pos;
    region=int(detail.x+.5);
    shine=detail.w;
    activity=0.;
    kind=int(surface+.5);
}
// Fragment
#version 330
in vec3 local, n, base;
in float shine, activity;
flat in int region, kind;
layout(location=0) out vec4 pixel;
layout(location=1) out float joint;

float mask(float v, float a, float b) {
    return smoothstep(a-.82,a+.82,v)*(1.-smoothstep(b-.82,b+.82,v));
}
float ellipse(vec2 p, vec2 center, vec2 radius) {
    vec2 d=(p-center)/radius;
    return 1.-smoothstep(.82,1.14,dot(d,d));
}

// Continue the highlights across the fabric of the shorts. Skin uses
// the vertex weights from fit_athlete.py, interpolated in skin.glsl.
float fabricMask(float x, float y, float z) {
    vec2 xz=vec2(x,z);
    if(region==15) {
        float quad=mask(z,7.+.42*x,40.5-.22*x-.35*local.x);
        return quad*smoothstep(-1.9,2.7,y-.12*local.x);
    }
    if(region==16) return mask(z,7.,39.5-.16*x)*smoothstep(.1,3.2,-y);
    if(region==18) return smoothstep(.5,5.2,-y)*ellipse(xz,vec2(9.2,-1.),vec2(10.9,11.));
    if(region==19) return mask(z,5.,34.)*smoothstep(3.,7.,-local.x);
    if(region==20) return mask(z,-2.,20.)*smoothstep(3.5,8.,local.x);
    if(region==22) return smoothstep(.8,5.,-y+.22*local.x)*(1.-smoothstep(7.,15.,z));
    return 0.;
}

void main() {
    vec3 N=normalize(n);
    vec3 V=vec3(0,0,1);
    vec3 L=normalize(vec3(-.82,1.,.52));
    float h=max(0.,dot(N,normalize(L+V)));
    float rim=pow(1.-clamp(N.z,0.,1.),2.7);
    float key=clamp(dot(N,L)*.63+.45,0.,1.);
    float edge=max(0.,dot(N,normalize(vec3(.82,.58,-.54))));
    float x=abs(local.x), y=local.y,z=local.z;
    float m=kind==16 ? activity : fabricMask(x,y,z);
    vec3 albedo=base;
    vec3 glacier=vec3(.439,.91,1.);
    // The trim and the grooved plate rims catch a narrow strip of light.
    if(kind==2) {
        float hem=mask(z,14.55,15.45);
        float seam=mask(y,-.6,.6)*smoothstep(7.,9.,local.x);
        albedo=mix(albedo,vec3(.17,.55,.68),max(hem,seam)*.88);
    }
    if(kind==4) albedo*=.78;
    if(kind==6) albedo=mix(vec3(.24,.63,.74),albedo,.48);
    if(kind==7 && shine<.8) {
        float radius=length(local.xy);
        float ring=mask(radius*75.,67.,69.)*smoothstep(.44,.49,abs(z));
        albedo=mix(albedo,vec3(.22,.54,.66),ring*.58);
    }
    vec3 fill=vec3(.36,.44,.51)+vec3(.61,.58,.55)*key+.07*N.y+.015*N.z;
    vec3 bounce=vec3(.19,.62,.79)*(.37*edge+.25*rim);
    float specular=(.065+.265*shine)*pow(h,30.+42.*shine);
    vec3 result=albedo*fill+bounce+specular;
    joint=kind==2 ? .18 : kind==3 ? .28 : 0.;
    if(kind==1 || kind>=8) {
        joint=.4+float(kind)/28.;
        // Soft box from above, cool bounce, and a narrow rim across the
        // silhouette. Matte material keeps the recesses of the sculpt legible.
        float diffuse=smoothstep(-.55,.97,dot(N,L));
        vec3 ambient=vec3(.351,.407,.46)+vec3(.052,.073,.092)*N.y;
        vec3 sky=vec3(.645,.612,.58)*diffuse;
        float side=pow(max(0.,dot(N,normalize(vec3(1.,.48,-.33)))),2.5);
        result=base*(ambient+sky)+vec3(.25,.62,.81)*(.48*side+.27*rim);
        result+=vec3(.032,.036,.038)*pow(h,14.);
        if(kind==16){
            // Preserve a soft chalk finish at the bridge of the nose and eyes.
            result*=.96+.06*smoothstep(-.4,.8,N.z);
            float eye=1.-smoothstep(.36,.79,length(vec2(abs(local.x)-3.08,(local.z-171.6)*1.25)));
            result*=1.-.44*eye*smoothstep(8.,9.2,local.y);
        }
    }
    if(shine>.85) {
        float sheen=.43+.20*cos(N.y*7.+N.x*2.)+.15*sin(N.y*12.);
        result+=vec3(.44,.50,.53)*(sheen-.26);
    }
    if(m>0.) {
        // Cyan is restricted to the active belly. The light follows the
        // volume so contractions remain readable even in the thumbnail.
        vec3 active=mix(vec3(.0,.38,.68),glacier,pow(key,1.8));
        float grain=(region<=2 ? z-.32*x : x+.07*z);
        active*=.985+.015*cos(grain*3.1);
        active+=.22*bounce+.12*specular;
        // A translucent continuation under the fabric preserves the hem.
        if(kind==2 || kind==3) active=mix(result,active,.72);
        result=mix(result,active,m);
    }
    // The studio consumes RGB. Alpha records the visible target for QA.
    pixel=vec4(result,m);
}
