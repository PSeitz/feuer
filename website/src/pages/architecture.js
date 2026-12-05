import React from 'react';
import ExplorerPage from '../components/ExplorerPage';
import explorers from '../generated/explorers.json';
import '../generated/architecture.css';

export default function ArchitecturePage() {
  return (
    <ExplorerPage
      title="Architecture"
      description="Interactive walkthrough of Feuer's request lifecycle, memory cache, disk storage, I/O queues, and retention policy."
      html={explorers.architecture}
    />
  );
}
