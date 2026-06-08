import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

interface StandardQRCodeProps {
  id?: string;
  value: string;
  size?: number;
  className?: string;
}

export const StandardQRCode: React.FC<StandardQRCodeProps> = ({
  id,
  value,
  size = 120,
  className = '',
}) => {
  // Pad size slightly for the wrapper to enclose the padding nicely
  const wrapperSize = size + 16; // 8px padding on each side (p-2)

  return (
    <div
      id={id}
      className={`relative inline-flex items-center justify-center bg-white p-2 rounded-2xl shadow-sm border border-zinc-200 ${className}`}
      style={{ width: wrapperSize, height: wrapperSize }}
    >
      <div className="w-full h-full bg-white flex items-center justify-center">
        <QRCodeSVG
          value={value}
          size={size}
          bgColor="#FFFFFF"
          fgColor="#18181B"
          level="H"
          includeMargin={true}
        />
      </div>
    </div>
  );
};
