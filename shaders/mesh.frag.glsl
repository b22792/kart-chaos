precision mediump float;
varying vec3 vColor;
varying vec3 vNormal;
varying float vGlow;
varying float vDepth;

void main() {
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.45, 0.85, 0.35));
  float diff = max(abs(dot(n, lightDir)), 0.0);
  vec3 col = vColor * (0.38 + 0.72 * diff) + vColor * vGlow * 0.9;
  float fog = smoothstep(70.0, 190.0, vDepth);
  col = mix(col, vec3(0.027, 0.043, 0.090), fog * 0.85);
  gl_FragColor = vec4(col, 1.0);
}
