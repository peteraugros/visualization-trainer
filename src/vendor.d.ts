// cm-chessboard ships plain JavaScript without type declarations.
declare module 'cm-chessboard/src/Chessboard.js' {
  export const Chessboard: any; export const COLOR: { white: string; black: string };
  export const INPUT_EVENT_TYPE: Record<string, string>; export const POINTER_EVENTS: Record<string, string>;
}
declare module 'cm-chessboard/src/extensions/markers/Markers.js' { export const Markers: any; }
declare module 'cm-chessboard/src/extensions/arrows/Arrows.js' { export const Arrows: any; }
declare module '@cvc-book' { const v: unknown; export default v; }
