import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const UsdtIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <img 
    src="/usdt_icon.png"
    alt="USDT"
    width={size} 
    height={size}
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', borderRadius: '50%', flexShrink: 0, ...style }}
  />
);

export const TronIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <img 
    src="/tron_icon.png"
    alt="TRON"
    width={size} 
    height={size}
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', borderRadius: '50%', flexShrink: 0, ...style }}
  />
);

export const SolanaIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => {
  // Generate a random ID for linear gradient so they don't collide if rendered multiple times
  const gradId1 = React.useId().replace(/:/g, '');
  const gradId2 = React.useId().replace(/:/g, '');
  const gradId3 = React.useId().replace(/:/g, '');
  
  return (
    <svg 
      width={size} 
      height={size} 
      viewBox="0 0 397 311" 
      fill="none" 
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
    >
      <path d="M64.6 237.9c-2.4-2.4-5.7-3.8-9.1-3.8H14.8c-5.8 0-9.8 6.2-7 11.3l27.1 49.3c2.4 2.4 5.7 3.8 9.1 3.8h333.7c5.8 0 9.8-6.2 7-11.3l-27.1-49.3c-2.4-2.4-5.7-3.8-9.1-3.8H64.6z" fill={`url(#${gradId1})`}/>
      <path d="M332.4 73.1c2.4 2.4 5.7 3.8 9.1 3.8h40.7c5.8 0 9.8-6.2 7-11.3L362.1 16.3c-2.4-2.4-5.7-3.8-9.1-3.8H19.3c-5.8 0-9.8 6.2-7 11.3l27.1 49.3c2.4 2.4 5.7 3.8 9.1 3.8h283.9z" fill={`url(#${gradId2})`}/>
      <path d="M27.1 127.1c-2.4 2.4-5.7 3.8-9.1 3.8H3.2c-5.8 0-9.8 6.2-7 11.3l27.1 49.3c2.4 2.4 5.7 3.8 9.1 3.8h333.7c5.8 0 9.8-6.2 7-11.3l-27.1-49.3c-2.4-2.4-5.7-3.8-9.1-3.8H27.1z" fill={`url(#${gradId3})`}/>
      <defs>
        <linearGradient id={gradId1} x1="392.1" y1="270" x2="4.8" y2="270" gradientUnits="userSpaceOnUse">
          <stop stopColor="#00FFA3"/>
          <stop offset="1" stopColor="#DC1FFF"/>
        </linearGradient>
        <linearGradient id={gradId2} x1="392.1" y1="45" x2="4.8" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#00FFA3"/>
          <stop offset="1" stopColor="#DC1FFF"/>
        </linearGradient>
        <linearGradient id={gradId3} x1="392.1" y1="157.5" x2="4.8" y2="157.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#00FFA3"/>
          <stop offset="1" stopColor="#DC1FFF"/>
        </linearGradient>
      </defs>
    </svg>
  );
};

export const BaseIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 40 40" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
  >
    <circle cx="20" cy="20" r="20" fill="#0052FF"/>
    <circle cx="20" cy="20" r="10" stroke="white" strokeWidth="4"/>
  </svg>
);

export const EthereumIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 40 40" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
  >
    {/* Top Left */}
    <path d="M20 3L9 21L20 26V3Z" fill="#627EEA"/>
    {/* Top Right */}
    <path d="M20 3L31 21L20 26V3Z" fill="#8A9FE8"/>
    {/* Bottom Left */}
    <path d="M20 28L9 23L20 37V28Z" fill="#627EEA"/>
    {/* Bottom Right */}
    <path d="M20 28L31 23L20 37V28Z" fill="#8A9FE8"/>
    {/* Shadow Left */}
    <path d="M20 26L9 21L20 28V26Z" fill="#3F52B4"/>
    {/* Shadow Right */}
    <path d="M20 26L31 21L20 28V26Z" fill="#4B61C8"/>
  </svg>
);

