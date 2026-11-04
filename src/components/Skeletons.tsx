import React from 'react';

export const DashboardSkeleton: React.FC = () => {
  return (
    <div className="kast-backdrop">
      <div className="kast-phone-frame">
        <div className="kast-dynamic-island" />
        <div className="kast-screen" style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: '20px', overflowY: 'auto' }}>
          
          {/* Top Bar Skeleton */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="fintech-skeleton" style={{ width: '42px', height: '42px', borderRadius: '50%' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div className="fintech-skeleton" style={{ width: '80px', height: '12px' }} />
                <div className="fintech-skeleton" style={{ width: '120px', height: '16px' }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <div className="fintech-skeleton" style={{ width: '38px', height: '38px', borderRadius: '50%' }} />
              <div className="fintech-skeleton" style={{ width: '38px', height: '38px', borderRadius: '50%' }} />
            </div>
          </div>

          {/* Main Balance Card Skeleton */}
          <div 
            style={{ 
              background: 'rgba(255, 255, 255, 0.02)', 
              border: '1px solid rgba(255, 255, 255, 0.05)', 
              borderRadius: '24px', 
              padding: '24px 20px', 
              display: 'flex', 
              flexDirection: 'column', 
              alignItems: 'center', 
              gap: '12px' 
            }}
          >
            <div className="fintech-skeleton" style={{ width: '110px', height: '13px' }} />
            <div className="fintech-skeleton" style={{ width: '200px', height: '42px', borderRadius: '12px' }} />
            <div className="fintech-skeleton" style={{ width: '90px', height: '20px', borderRadius: '100px' }} />
          </div>

          {/* 3 Circular Actions Skeleton */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '32px', margin: '4px 0' }}>
            {[1, 2, 3].map((i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                <div className="fintech-skeleton" style={{ width: '56px', height: '56px', borderRadius: '50%' }} />
                <div className="fintech-skeleton" style={{ width: '44px', height: '10px' }} />
              </div>
            ))}
          </div>

          {/* Banner Card Skeleton */}
          <div 
            className="fintech-skeleton" 
            style={{ width: '100%', height: '110px', borderRadius: '20px' }} 
          />

          {/* Recent Activity List Skeleton */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="fintech-skeleton" style={{ width: '130px', height: '16px' }} />
              <div className="fintech-skeleton" style={{ width: '50px', height: '12px' }} />
            </div>

            {[1, 2, 3, 4].map((i) => (
              <div 
                key={i} 
                style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  padding: '12px 14px', 
                  background: 'rgba(255, 255, 255, 0.015)', 
                  border: '1px solid rgba(255, 255, 255, 0.04)', 
                  borderRadius: '16px' 
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="fintech-skeleton" style={{ width: '38px', height: '38px', borderRadius: '50%' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="fintech-skeleton" style={{ width: '120px', height: '14px' }} />
                    <div className="fintech-skeleton" style={{ width: '70px', height: '10px' }} />
                  </div>
                </div>
                <div className="fintech-skeleton" style={{ width: '65px', height: '16px' }} />
              </div>
            ))}
          </div>

        </div>
      </div>
    </div>
  );
};

export const CardSkeleton: React.FC = () => {
  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Physical Card Mockup Skeleton */}
      <div 
        style={{ 
          width: '100%', 
          aspectRatio: '1.586', 
          background: 'linear-gradient(135deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.01))', 
          border: '1px solid rgba(255, 255, 255, 0.06)', 
          borderRadius: '20px', 
          padding: '24px', 
          display: 'flex', 
          flexDirection: 'column', 
          justifyContent: 'space-between',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="fintech-skeleton" style={{ width: '42px', height: '30px', borderRadius: '6px' }} />
          <div className="fintech-skeleton" style={{ width: '60px', height: '22px', borderRadius: '4px' }} />
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', margin: '20px 0' }}>
          <div className="fintech-skeleton" style={{ width: '22%', height: '16px' }} />
          <div className="fintech-skeleton" style={{ width: '22%', height: '16px' }} />
          <div className="fintech-skeleton" style={{ width: '22%', height: '16px' }} />
          <div className="fintech-skeleton" style={{ width: '22%', height: '16px' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="fintech-skeleton" style={{ width: '120px', height: '14px' }} />
          <div className="fintech-skeleton" style={{ width: '50px', height: '14px' }} />
        </div>
      </div>

      {/* Card Actions Skeleton */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
        {[1, 2, 3].map((i) => (
          <div key={i} className="fintech-skeleton" style={{ height: '44px', borderRadius: '14px' }} />
        ))}
      </div>

      {/* Card Details Skeleton Box */}
      <div 
        style={{ 
          background: 'rgba(255, 255, 255, 0.015)', 
          border: '1px solid rgba(255, 255, 255, 0.04)', 
          borderRadius: '20px', 
          padding: '20px', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '14px' 
        }}
      >
        <div className="fintech-skeleton" style={{ width: '140px', height: '14px' }} />
        <div className="fintech-skeleton" style={{ width: '100%', height: '8px', borderRadius: '4px' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div className="fintech-skeleton" style={{ width: '80px', height: '12px' }} />
          <div className="fintech-skeleton" style={{ width: '80px', height: '12px' }} />
        </div>
      </div>
    </div>
  );
};

export const KycSkeleton: React.FC = () => {
  return (
    <div 
      style={{ 
        minHeight: '100vh', 
        background: 'radial-gradient(circle at 50% 10%, #15100c 0%, #070709 60%, #030304 100%)', 
        display: 'flex', 
        flexDirection: 'column', 
        alignItems: 'center', 
        justifyContent: 'center', 
        padding: '32px 16px', 
        boxSizing: 'border-box' 
      }}
    >
      <div className="fintech-skeleton" style={{ width: '140px', height: '36px', marginBottom: '28px', borderRadius: '8px' }} />

      <div 
        style={{ 
          maxWidth: '440px', 
          width: '100%', 
          background: 'rgba(18, 18, 22, 0.85)', 
          border: '1px solid rgba(255, 255, 255, 0.08)', 
          borderRadius: '24px', 
          padding: '32px 24px', 
          boxSizing: 'border-box', 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          gap: '16px' 
        }}
      >
        <div className="fintech-skeleton" style={{ width: '60px', height: '60px', borderRadius: '20px' }} />
        <div className="fintech-skeleton" style={{ width: '220px', height: '20px' }} />
        <div className="fintech-skeleton" style={{ width: '280px', height: '14px' }} />
        
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px', margin: '12px 0' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="fintech-skeleton" style={{ width: '100%', height: '56px', borderRadius: '16px' }} />
          ))}
        </div>

        <div className="fintech-skeleton" style={{ width: '100%', height: '50px', borderRadius: '14px' }} />
      </div>
    </div>
  );
};
