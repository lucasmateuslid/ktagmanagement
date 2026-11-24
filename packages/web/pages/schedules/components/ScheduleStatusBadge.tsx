import React from 'react';
import { Badge } from '../../../components/ui';
import { statusTone } from '../utils/scheduleDomain';

export const ScheduleStatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <Badge tone={statusTone(status)}>{status}</Badge>
);
