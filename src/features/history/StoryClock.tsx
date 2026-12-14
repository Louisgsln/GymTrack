import { G, Path } from 'react-native-svg';

// A compact display face with a fixed advance so the time keeps the same
// silhouette across devices, including when a system font is substituted.
const glyphs: Record<string, string> = {
  '0': 'M43 0H61Q104 0 104 45V101Q104 146 61 146H43Q0 146 0 101V45Q0 0 43 0ZM49 31Q35 31 35 48V98Q35 115 49 115H55Q69 115 69 98V48Q69 31 55 31Z',
  '1': 'M2 25 42 2H72V114H101V144H2V114H36V42L16 54Z',
  '2': 'M1 43Q4 0 52 0Q103 0 103 43Q103 68 70 90L38 113H103V144H1V116Q1 107 12 98L55 65Q68 54 68 44Q68 30 52 30Q36 30 35 48Z',
  '3': 'M1 2H101V30L70 57Q104 62 104 98Q104 146 51 146Q5 146 0 105L34 99Q37 116 52 116Q70 116 70 98Q70 81 52 81H32V59L64 32H1Z',
  '4': 'M51 2H94V85H106V115H94V144H60V115H0V87ZM60 43 33 85H60Z',
  '5': 'M7 2H100V32H37L35 53Q42 47 59 47Q104 47 104 95Q104 146 51 146Q6 146 0 106L34 101Q37 116 52 116Q70 116 70 96Q70 76 52 76Q39 76 34 87L3 82Z',
  '6': 'M100 35 68 42Q64 29 51 29Q32 29 32 61Q41 51 60 51Q104 51 104 96Q104 146 51 146Q0 146 0 88V60Q0 0 52 0Q90 0 100 35ZM52 78Q34 78 34 97Q34 117 52 117Q70 117 70 97Q70 78 52 78Z',
  '7': 'M0 2H104V31L54 144H16L68 34H0Z',
  '8': 'M20 70Q4 60 4 39Q4 0 52 0Q100 0 100 39Q100 60 84 70Q104 80 104 103Q104 146 52 146Q0 146 0 103Q0 80 20 70ZM52 27Q37 27 37 42Q37 56 52 56Q67 56 67 42Q67 27 52 27ZM52 84Q34 84 34 101Q34 118 52 118Q70 118 70 101Q70 84 52 84Z',
  '9': 'M4 111 36 104Q40 117 53 117Q72 117 72 85Q63 95 44 95Q0 95 0 50Q0 0 53 0Q104 0 104 58V86Q104 146 52 146Q14 146 4 111ZM52 68Q70 68 70 49Q70 29 52 29Q34 29 34 49Q34 68 52 68Z',
  ':': 'M0 37H32V69H0ZM0 95H32V127H0Z',
};

export function StoryClock({ time }: { time: string }) {
  let width = 0;
  const digits = Array.from(time, (digit) => {
    const x = width;
    width += digit === ':' ? 44 : 116;
    return { digit, x };
  });
  const scale = 820 / (width - 12);
  return (
    <G
      transform={`translate(130 443) scale(${scale}) matrix(1 0 -0.15 1 11 -73)`}
    >
      {['shadow', 'face'].map((layer) => (
        <G key={layer} y={layer === 'shadow' ? 8 : 0}>
          {digits.map(({ digit, x }) => (
            <Path
              key={x}
              x={x}
              d={glyphs[digit]}
              fillRule="evenodd"
              fill={
                layer === 'shadow'
                  ? '#122554'
                  : digit === ':'
                    ? '#72F4FF'
                    : 'url(#ice)'
              }
              stroke={layer === 'shadow' ? '#122554' : 'none'}
              strokeWidth={8}
              strokeLinejoin="round"
            />
          ))}
        </G>
      ))}
    </G>
  );
}
