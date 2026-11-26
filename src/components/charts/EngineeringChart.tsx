import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppStore } from '@/stores/useAppStore';

export interface ChartPoint {
  x: number | string;
  y: number;
  y2?: number;
  label?: string;
}

export function EngineeringChart({
  title,
  type = 'line',
  data,
  xLabel,
  yLabel,
  y2Label,
  height = 220,
}: {
  title: string;
  type?: 'line' | 'bar';
  data: ChartPoint[];
  xLabel: string;
  yLabel: string;
  y2Label?: string;
  height?: number;
}) {
  const uiTheme = useAppStore((s) => s.preferences.uiTheme ?? 'soft_dark');
  const uiTextScale = useAppStore((s) => s.preferences.uiTextScale ?? 'compact');

  const axisFontSize = uiTextScale === 'large' ? 13 : uiTextScale === 'comfortable' ? 12 : 11;
  const chartPalette =
    uiTheme === 'light'
      ? {
          grid: '#CBD5E1',
          tick: '#334155',
          stroke: '#94A3B8',
          tooltipBg: '#FFFFFF',
          tooltipBorder: '#CBD5E1',
          tooltipColor: '#111827',
          cyan: '#0369A1',
          orange: '#C2410C',
        }
      : uiTheme === 'soft_dark'
        ? {
            grid: '#323846',
            tick: '#B2BAC7',
            stroke: '#4A5368',
            tooltipBg: '#20242C',
            tooltipBorder: '#3A4152',
            tooltipColor: '#E2E6EC',
            cyan: '#64D2EC',
            orange: '#FFA95E',
          }
        : {
            grid: '#222222',
            tick: '#A1A1AA',
            stroke: '#292929',
            tooltipBg: '#111111',
            tooltipBorder: '#292929',
            tooltipColor: '#F5F5F5',
            cyan: '#00D9FF',
            orange: '#FF9B45',
          };

  if (data.length === 0) {
    return (
      <div className="border border-[#292929] bg-[#0D0D0D] rounded-[2px] p-4 text-xs text-[#A1A1AA]">
        No data series available for {title}.
      </div>
    );
  }

  return (
    <div className="border border-[#292929] bg-[#0D0D0D] rounded-[2px] p-3">
      <div className="text-xs font-medium text-[#F5F5F5] mb-2">{title}</div>
      <div style={{ width: '100%', height }}>
        <ResponsiveContainer width="100%" height="100%">
          {type === 'bar' ? (
            <BarChart data={data} margin={{ top: 6, right: 14, left: 0, bottom: 18 }}>
              <CartesianGrid stroke={chartPalette.grid} strokeDasharray="2 2" />
              <XAxis
                dataKey="label"
                tick={{ fill: chartPalette.tick, fontSize: axisFontSize }}
                stroke={chartPalette.stroke}
                label={{
                  value: xLabel,
                  position: 'insideBottom',
                  offset: -10,
                  fill: chartPalette.tick,
                  fontSize: axisFontSize,
                }}
              />
              <YAxis
                tick={{ fill: chartPalette.tick, fontSize: axisFontSize }}
                stroke={chartPalette.stroke}
                width={52}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: chartPalette.tooltipBg,
                  borderColor: chartPalette.tooltipBorder,
                  fontSize: `${axisFontSize}px`,
                  color: chartPalette.tooltipColor,
                }}
              />
              <Bar dataKey="y" name={yLabel} fill={chartPalette.cyan} radius={[2, 2, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart data={data} margin={{ top: 6, right: 16, left: 0, bottom: 18 }}>
              <CartesianGrid stroke={chartPalette.grid} strokeDasharray="2 2" />
              <XAxis
                dataKey="x"
                tick={{ fill: chartPalette.tick, fontSize: axisFontSize }}
                stroke={chartPalette.stroke}
                label={{
                  value: xLabel,
                  position: 'insideBottom',
                  offset: -10,
                  fill: chartPalette.tick,
                  fontSize: axisFontSize,
                }}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: chartPalette.tick, fontSize: axisFontSize }}
                stroke={chartPalette.stroke}
                width={52}
              />
              {y2Label && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: chartPalette.orange, fontSize: axisFontSize }}
                  stroke={chartPalette.stroke}
                  width={48}
                />
              )}
              <Tooltip
                contentStyle={{
                  backgroundColor: chartPalette.tooltipBg,
                  borderColor: chartPalette.tooltipBorder,
                  fontSize: `${axisFontSize}px`,
                  color: chartPalette.tooltipColor,
                }}
              />
              <Legend wrapperStyle={{ fontSize: `${axisFontSize}px`, color: chartPalette.tick }} />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="y"
                name={yLabel}
                stroke={chartPalette.cyan}
                strokeWidth={2}
                dot={{ r: 3, fill: chartPalette.cyan }}
              />
              {y2Label && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="y2"
                  name={y2Label}
                  stroke={chartPalette.orange}
                  strokeWidth={2}
                  dot={{ r: 3, fill: chartPalette.orange }}
                />
              )}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
