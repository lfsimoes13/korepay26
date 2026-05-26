import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const UsdtIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 32 32" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
  >
    <circle cx="16" cy="16" r="16" fill="#26A17B"/>
    <path d="M17.922 17.383v-1.636h3.693v-2.316h-3.693v-2.029h4.341V9.086h-9.924V11.4h4.341v2.029h-3.693v-2.316h3.693v1.636c-2.312.115-4.04.606-4.04 1.196s1.728 1.082 4.04 1.197v4.619h3.693v-4.619c2.311-.115 4.04-.606 4.04-1.197s-1.729-1.081-4.04-1.196zm0 1.942v-.004c-.035.002-.07.004-.106.006-.06.002-.122.003-.183.004-.15.003-.302.005-.458.005s-.308-.002-.458-.005c-.062-.001-.123-.002-.183-.004-.036-.002-.071-.004-.106-.006v.004c-1.895-.084-3.238-.433-3.238-.857s1.343-.773 3.238-.857v.004c.035-.002.071-.004.106-.006.06-.001.121-.003.183-.004.15-.003.302-.005.458-.005s.308.002.458.005c.061.001.123.003.183.004.036.002.071.004.106.006v-.004c1.895.084 3.238.433 3.238.857s-1.343.773-3.238.857z" fill="white"/>
  </svg>
);

export const TronIcon: React.FC<IconProps> = ({ size = 20, className = '', style = {} }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 40 40" 
    fill="none" 
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
  >
    <path d="M20 5L32 15L20 35L8 15L20 5Z" fill="#EC0623"/>
    <path d="M20 5L32 15L20 18.5V5Z" fill="#F36474"/>
    <path d="M20 18.5L32 15L20 35V18.5Z" fill="#C10319"/>
    <path d="M8 15L20 5V18.5L8 15Z" fill="#FA8694"/>
    <path d="M8 15L20 18.5V35L8 15Z" fill="#91000F"/>
  </svg>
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

