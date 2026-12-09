import React from 'react';
import {
  parseMarkdownBlocks,
  type InlineToken,
  type MarkdownBlock,
} from './markdownParser';

function renderInline(tokens: InlineToken[], keyPrefix = 'in'): React.ReactNode {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (tok.type) {
      case 'text':
        return <React.Fragment key={key}>{tok.value}</React.Fragment>;
      case 'bold':
        return (
          <strong key={key} style={{ color: '#FAFAFA', fontWeight: 600 }}>
            {renderInline(tok.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} style={{ color: '#E4E4E7', fontStyle: 'italic' }}>
            {renderInline(tok.children, key)}
          </em>
        );
      case 'bold_italic':
        return (
          <strong key={key} style={{ color: '#FAFAFA', fontWeight: 600, fontStyle: 'italic' }}>
            {renderInline(tok.children, key)}
          </strong>
        );
      case 'strike':
        return (
          <del key={key} style={{ color: '#71717A' }}>
            {renderInline(tok.children, key)}
          </del>
        );
      case 'code':
        return (
          <code
            key={key}
            style={{
              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
              fontSize: '0.88em',
              background: 'rgba(255, 255, 255, 0.07)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              color: '#F4F4F5',
              padding: '1.5px 6px',
              borderRadius: 6,
            }}
          >
            {tok.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: '#FF8E53',
              textDecoration: 'underline',
              textUnderlineOffset: 3,
              fontWeight: 500,
            }}
          >
            {renderInline(tok.label, key)}
          </a>
        );
    }
  });
}

export const MarkdownContent: React.FC<{ content: string }> = ({ content }) => {
  const blocks = React.useMemo(() => parseMarkdownBlocks(content), [content]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, color: '#D4D4D8', fontSize: 14, lineHeight: 1.6 }}>
      {blocks.map((block: MarkdownBlock, bIdx: number) => {
        const key = `md-${bIdx}`;

        if (block.type === 'heading') {
          const sizes: Record<1 | 2 | 3 | 4, number> = { 1: 17.5, 2: 16, 3: 14.5, 4: 13.5 };
          return (
            <div
              key={key}
              style={{
                fontSize: sizes[block.level],
                fontWeight: 700,
                color: '#FAFAFA',
                letterSpacing: '-0.015em',
                lineHeight: 1.35,
                marginTop: bIdx === 0 ? 0 : 4,
              }}
            >
              {renderInline(block.tokens, key)}
            </div>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={key} style={{ margin: 0, color: '#D4D4D8' }}>
              {renderInline(block.tokens, key)}
            </p>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul
              key={key}
              style={{
                margin: 0,
                padding: 0,
                listStyle: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {block.items.map((item, iIdx) => (
                <li
                  key={`${key}-${iIdx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 9,
                  }}
                >
                  <span
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: '50%',
                      background: '#FF6B2B',
                      marginTop: 9,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ flex: 1, minWidth: 0 }}>{renderInline(item, `${key}-${iIdx}`)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol
              key={key}
              start={block.start}
              style={{
                margin: 0,
                padding: 0,
                listStyle: 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
              }}
            >
              {block.items.map((item, iIdx) => (
                <li
                  key={`${key}-${iIdx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 9,
                  }}
                >
                  <span
                    style={{
                      minWidth: 20,
                      height: 20,
                      borderRadius: 6,
                      background: 'rgba(255, 255, 255, 0.06)',
                      color: '#FAFAFA',
                      fontSize: 11.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginTop: 2,
                      flexShrink: 0,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {block.start + iIdx}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>{renderInline(item, `${key}-${iIdx}`)}</span>
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={key}
              style={{
                margin: 0,
                padding: '8px 12px',
                borderLeft: '2.5px solid #FF6B2B',
                background: 'rgba(255, 255, 255, 0.03)',
                borderRadius: '0 10px 10px 0',
                color: '#E4E4E7',
                fontSize: 13.5,
              }}
            >
              {renderInline(block.tokens, key)}
            </blockquote>
          );
        }

        if (block.type === 'codeblock') {
          return (
            <pre
              key={key}
              style={{
                margin: 0,
                padding: '11px 13px',
                borderRadius: 12,
                background: '#111215',
                border: '1px solid rgba(255, 255, 255, 0.07)',
                overflowX: 'auto',
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: 12.5,
                lineHeight: 1.5,
                color: '#E4E4E7',
              }}
            >
              <code>{block.code}</code>
            </pre>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={key}
              style={{
                border: 'none',
                height: 1,
                background: 'rgba(255, 255, 255, 0.08)',
                margin: '4px 0',
              }}
            />
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={key}
              style={{
                overflowX: 'auto',
                borderRadius: 12,
                border: '1px solid rgba(255, 255, 255, 0.08)',
                background: '#131418',
              }}
            >
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 12.5,
                  lineHeight: 1.45,
                }}
              >
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)', borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                    {block.headers.map((h, hIdx) => (
                      <th
                        key={`${key}-h-${hIdx}`}
                        style={{
                          padding: '8px 11px',
                          textAlign: block.aligns[hIdx] || 'left',
                          color: '#FAFAFA',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {renderInline(h, `${key}-h-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={`${key}-r-${rIdx}`}
                      style={{
                        borderBottom:
                          rIdx < block.rows.length - 1
                            ? '1px solid rgba(255, 255, 255, 0.05)'
                            : 'none',
                      }}
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={`${key}-r-${rIdx}-${cIdx}`}
                          style={{
                            padding: '8px 11px',
                            textAlign: block.aligns[cIdx] || 'left',
                            color: '#D4D4D8',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {renderInline(cell, `${key}-r-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
};
