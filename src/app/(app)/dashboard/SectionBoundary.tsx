'use client';

import { TriangleAlert } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { EmptyState } from '@/components/vbds';

/* ════════════════════════════════════════════════════════════════════
   Error boundary for one dashboard section.

   A group whose data call throws shows a danger state in its own place,
   and the other groups still render. Each group and the watchlist has its
   own boundary (wrapping its Suspense), so one failure never blanks the
   page.
   ════════════════════════════════════════════════════════════════════ */

interface SectionBoundaryProps {
  /** The section's name. Shown in the danger state. */
  title: string;
  children: ReactNode;
}

interface SectionBoundaryState {
  failed: boolean;
}

export class SectionBoundary extends Component<SectionBoundaryProps, SectionBoundaryState> {
  state: SectionBoundaryState = { failed: false };

  static getDerivedStateFromError(): SectionBoundaryState {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="astra-dash-group" aria-label={this.props.title}>
          <EmptyState
            tone="danger"
            icon={<TriangleAlert size={22} />}
            title={this.props.title}
            description="Could not load this section."
          />
        </section>
      );
    }
    return this.props.children;
  }
}
