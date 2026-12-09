import React from 'react';

interface DotMatrixMoneyProps {
  value: string;
  className?: string;
  style?: React.CSSProperties;
}

export const DotMatrixMoney: React.FC<DotMatrixMoneyProps> = ({
  value,
  className = '',
  style,
}) => {
  // เว้นวรรค 1 วรรคระหว่างหน่วยเงิน (฿, $, €, £, ¥, ₩) กับตัวเลขเพื่อให้อ่านสบายตา
  const formattedWithSpace = value.replace(/([฿$€£¥₩])\s*(?=\d)/g, '$1 ');

  return (
    <span className={`gf-kpi-dot-font ${className}`.trim()} style={style}>
      {formattedWithSpace}
    </span>
  );
};