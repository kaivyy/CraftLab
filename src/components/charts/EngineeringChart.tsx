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
  if (data.length === 0) {
    return (
      <div className="border border-[#292929] bg-[#0D0D0D] rounded-[2px] p-4 text-xs text-[#8A8A8A]">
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
              <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
              <XAxis
                dataKey="label"
                tick={{ fill: '#8A8A8A', fontSize: 11 }}
                stroke="#292929"
                label={{ value: xLabel, position: 'insideBottom', offset: -10, fill: '#8A8A8A', fontSize: 11 }}
              />
              <YAxis
                tick={{ fill: '#8A8A8A', fontSize: 11 }}
                stroke="#292929"
                width={52}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111111',
                  borderColor: '#292929',
                  fontSize: '11px',
                  color: '#F5F5F5',
                }}
              />
              <Bar dataKey="y" name={yLabel} fill="#00D9FF" radius={[2, 2, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart data={data} margin={{ top: 6, right: 16, left: 0, bottom: 18 }}>
              <CartesianGrid stroke="#222222" strokeDasharray="2 2" />
              <XAxis
                dataKey="x"
                tick={{ fill: '#8A8A8A', fontSize: 11 }}
                stroke="#292929"
                label={{ value: xLabel, position: 'insideBottom', offset: -10, fill: '#8A8A8A', fontSize: 11 }}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: '#8A8A8A', fontSize: 11 }}
                stroke="#292929"
                width={52}
              />
              {y2Label && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  tick={{ fill: '#FF9B45', fontSize: 11 }}
                  stroke="#292929"
                  width={48}
                />
              )}
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111111',
                  borderColor: '#292929',
                  fontSize: '11px',
                  color: '#F5F5F5',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="y"
                name={yLabel}
                stroke="#00D9FF"
                strokeWidth={2}
                dot={{ r: 3, fill: '#00D9FF' }}
              />
              {y2Label && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="y2"
                  name={y2Label}
                  stroke="#FF9B45"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#FF9B45' }}
                />
              )}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
