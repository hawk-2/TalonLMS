import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';

import { layoutDiagram, LINE_HEIGHT, type GraphEdge, type GraphNode, type Point } from '@/data/diagram-layout';
import { fonts, radius } from '@/theme/tokens';
import { useColors } from '@/theme/use-colors';

const HEAD = 6;

/** The arrowhead at the end of a line, pointing the way its last segment runs. */
function head(points: Point[]) {
  const [x, y] = points[points.length - 1];
  const [px, py] = points[points.length - 2];
  const angle = Math.atan2(y - py, x - px);
  const side = (turn: number) => `${x - HEAD * Math.cos(angle + turn)} ${y - HEAD * Math.sin(angle + turn)}`;
  return `M${x} ${y} L${side(0.5)} L${side(-0.5)} Z`;
}

export function Diagram({ nodes, edges }: { nodes: GraphNode[]; edges: GraphEdge[] }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const layout = layoutDiagram(nodes, edges, width);
  const name = (id: string) => nodes.find((n) => n.id === id)?.label ?? id;
  // Screen readers get the same facts as sentences.
  const spoken = edges.length
    ? edges.map((e) => `${name(e.from)} ${e.label ?? 'leads to'} ${name(e.to)}`).join('. ')
    : nodes.map((n) => n.label).join(', ');

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Diagram. ${spoken}`}
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}>
      <Svg width={width} height={layout.height}>
        {layout.edges.map((e, i) => (
          <Path key={`line${i}`} d={`M${e.points.map((p) => p.join(' ')).join(' L')}`} stroke={colors.outline} strokeWidth={1.5} fill="none" />
        ))}
        {layout.edges.map((e, i) => (
          <Path key={`head${i}`} d={head(e.points)} fill={colors.outline} />
        ))}
        {layout.nodes.map((n) => (
          <Rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.h} rx={radius.card} fill={colors.selected} />
        ))}
        {layout.nodes.flatMap((n) =>
          n.lines.map((line, i) => (
            <SvgText
              key={`${n.id}-${i}`}
              x={n.x + n.w / 2}
              y={n.y + (n.h - n.lines.length * LINE_HEIGHT) / 2 + i * LINE_HEIGHT + 12}
              fill={colors.onSelected}
              fontFamily={fonts.medium}
              fontSize={12}
              textAnchor="middle">
              {line}
            </SvgText>
          )),
        )}
        {layout.edges.map((e, i) =>
          e.label ? (
            <SvgText
              key={`label${i}`}
              x={e.labelAt[0]}
              y={e.labelAt[1] + 4}
              fill={colors.textMuted}
              stroke={colors.surface}
              strokeWidth={4}
              fontSize={11}
              fontFamily={fonts.body}
              textAnchor="middle">
              {e.label}
            </SvgText>
          ) : null,
        )}
        {/* The stroke above paints a backing behind each label; this draws the letters on top. */}
        {layout.edges.map((e, i) =>
          e.label ? (
            <SvgText key={`ink${i}`} x={e.labelAt[0]} y={e.labelAt[1] + 4} fill={colors.textMuted} fontSize={11} fontFamily={fonts.body} textAnchor="middle">
              {e.label}
            </SvgText>
          ) : null,
        )}
      </Svg>
    </View>
  );
}
