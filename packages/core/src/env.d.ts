declare module '*.css?inline' {
  const css: string;
  export default css;
}

declare module 'hls.js/light' {
  import Hls from 'hls.js';
  export default Hls;
}
