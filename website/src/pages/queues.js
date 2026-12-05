import React from 'react';
import ExplorerPage from '../components/ExplorerPage';
import explorers from '../generated/explorers.json';
import '../generated/queues.css';

export default function QueuesPage() {
  return (
    <ExplorerPage
      title="I/O Queues"
      description="Interactive comparison of Feuer and Foyer's NVMe io_uring read and write queues."
      html={explorers.queues}
    />
  );
}
