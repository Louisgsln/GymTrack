// Vertex
#version 330
in vec3 pos;
in vec3 normal;
in vec3 origin, ax, ay, az, paint;
in vec4 detail;
in float twist;
uniform mat4 camera;
uniform mat3 orient;
out vec3 local, n, base;
out float shine;
out vec3 world;
flat out int region;
void main() {
    vec3 p=pos;
    vec3 N=normal;
    if(detail.y!=0 || detail.z!=1) {
        float a=clamp((pos.z-94.0)/50.0,0.,1.)*3.141593;
        float t=sin(a)*sin(a);
        float k=mix(1.,detail.z,t);
        p.xy*=k;
        p.y+=t*detail.y;
        N.z-=sin(2.*a)*0.062832*(detail.y*N.y + dot(pos.xy,N.xy)*(detail.z-1.));
    }
    // Let the lower spine follow a fixed pelvis while the shoulders turn.
    if(twist!=0.) {
        float u=clamp((pos.z-97.)/43.,0.,1.);
        float angle=twist*(1.-u*u*(3.-2.*u));
        mat2 r=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        N.z+=twist*6.*u*(1.-u)/43.*dot(N.xy,vec2(-p.y,p.x));
        p.xy=r*p.xy;
        N.xy=r*N.xy;
    }
    world=origin+mat3(ax,ay,az)*p;
    gl_Position=camera*vec4(world,1.);
    n=orient * (mat3(ax/dot(ax,ax),ay/dot(ay,ay),az/dot(az,az))*N);
    base=paint;
    local=pos;
    region=int(detail.x+.5);
    shine=detail.w;
}
// Fragment
#version 330
in vec3 local, n, base, world;
in float shine;
flat in int region;
layout(location=0) out vec4 pixel;
float mask(float v,float a,float b) {return smoothstep(a-.8,a+.8,v)*(1.-smoothstep(b-.8,b+.8,v));}
void main() {
    vec3 N=normalize(n);
    vec3 L=normalize(vec3(-.62,.91,.7));
    vec3 V=vec3(0,0,1);
    float h=max(0.,dot(N,normalize(L+V)));
    float rim=pow(1.-clamp(N.z,0.,1.),2.5);
    float key=clamp(dot(N,L)*.52+.47,0.,1.);
    float edge=max(0.,dot(N,normalize(vec3(.74,.67,-.56))));
    float x=abs(local.x), y=local.y,z=local.z;
    float m=0.;
    if (region==1) m=mask(z,131.4,147.2)*smoothstep(8.,11.3,y)*smoothstep(.2,1.2,x);
    if (region==2) m=mask(z,139.5,147.5)*smoothstep(7.,10.5,y)*smoothstep(.4,1.5,x);
    if (region==3) m=mask(z,105.,131.2)*smoothstep(8.,10.2,y)*mask(x,.3,7.+(z-109.)*.14);
    if (region==4) m=mask(z,104.,130.)*smoothstep(8.,11.,x)*mask(y,.3,12.);
    if (region==5) m=mask(z,112.,143.)*smoothstep(5.,9.,x)*smoothstep(0.,6.,-y);
    if (region==6) m=mask(z,114.,151.)*smoothstep(3.,7.,-y);
    if (region==7) m=mask(z,127.,158.)*smoothstep(2.,6.,-y)*mask(x,0.,16.-abs(145.-z)*.68);
    if (region==8) m=mask(z,103.,126.)*smoothstep(5.,8.,-y)*mask(x,0.,7.);
    if (region==9) m=mask(z,150.,164.);
    if (region==10) m=mask(z,5.,28.)*smoothstep(1.,4.,-y);
    if (region==11) m=smoothstep(.5,4.,y);
    if (region==12) m=smoothstep(.5,4.,-y);
    if (region==13) m=smoothstep(1.,4.,local.x);
    if (region==14) m=mask(z,2.,23.);
    if (region==15) m=mask(z,21.,40.)*smoothstep(-2.,4.,y);
    if (region==16) m=mask(z,21.,39.)*smoothstep(1.,5.,-y);
    if (region==17) m=mask(z,1.,25.)*smoothstep(-1.,3.,-y);
    if (region==18) m=smoothstep(4.,10.,-y);
    if (region==19) m=smoothstep(3.,8.,-local.x);
    if (region==20) m=smoothstep(3.,8.,local.x);
    if (region==21) m=smoothstep(1.7,3.8,z);
    if (region==22) m=smoothstep(4.,9.,-y)*(1.-smoothstep(9.,19.,z));
    vec3 albedo=mix(base,vec3(.105,.395,.955),m);
    vec3 fill=vec3(.55,.605,.698) + .13*N.y + vec3(.32,.304,.265)*key + .07*N.z;
    vec3 reflected=vec3(.56,.74,1.)*(.23*edge+.09*rim);
    float specular=(.095+.31*shine)*pow(h,23.+43.*shine);
    vec3 finalColor=albedo*fill+reflected+specular;
    if(shine>.85) {
        float sheen=.48+.26*cos(N.y*7.+N.x*2.)+.21*sin(N.y*13.);
        finalColor+=vec3(.44,.48,.52)*(sheen-.25);
    }
    pixel=vec4(finalColor,1.);
}
