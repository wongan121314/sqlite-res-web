/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  Bell,
  Braces,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Clock,
  Dice5,
  Fingerprint,
  GitBranch,
  Globe,
  ListPlus,
  MessageSquare,
  MonitorSmartphone,
  OctagonX,
  Repeat,
  Share2,
  Split,
  StickyNote,
  TextCursorInput,
  Type,
  Variable,
} from 'lucide-react';
import { FlowBlockType } from './types';

export function BlockIcon({
  type,
  className = 'w-4 h-4',
}: {
  type: FlowBlockType;
  className?: string;
}) {
  switch (type) {
    case 'notification':
      return <Bell className={className} />;
    case 'show_message':
      return <MessageSquare className={className} />;
    case 'open_screen':
      return <MonitorSmartphone className={className} />;
    case 'http_request':
      return <Globe className={className} />;
    case 'share':
      return <Share2 className={className} />;
    case 'log_event':
      return <Activity className={className} />;
    case 'delay':
      return <Clock className={className} />;
    case 'if_else':
      return <GitBranch className={className} />;
    case 'choice_branch':
      return <Split className={className} />;
    case 'repeat_loop':
      return <Repeat className={className} />;
    case 'stop_flow':
      return <OctagonX className={className} />;
    case 'compare':
      return <CheckCircle2 className={className} />;
    case 'user_input':
      return <TextCursorInput className={className} />;
    case 'set_variable':
      return <Variable className={className} />;
    case 'math_calc':
      return <Calculator className={className} />;
    case 'format_text':
      return <Type className={className} />;
    case 'list_append':
      return <ListPlus className={className} />;
    case 'transform_json':
      return <Braces className={className} />;
    case 'generate_id':
      return <Fingerprint className={className} />;
    case 'timestamp':
      return <CalendarClock className={className} />;
    case 'random_value':
      return <Dice5 className={className} />;
    case 'comment_note':
      return <StickyNote className={className} />;
    default:
      return <Variable className={className} />;
  }
}
