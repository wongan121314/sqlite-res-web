/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  Braces,
  Calculator,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  CornerDownRight,
  CornerUpLeft,
  Dice5,
  FileJson2,
  FilePenLine,
  FilePlus2,
  Fingerprint,
  GitBranch,
  Globe,
  Hash,
  HelpCircle,
  KeyRound,
  Layers,
  ListChecks,
  ListFilter,
  ListPlus,
  Lock,
  MessageSquare,
  MonitorSmartphone,
  OctagonX,
  Radio,
  Regex,
  Repeat,
  Repeat2,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sigma,
  Split,
  StickyNote,
  TextCursorInput,
  ToggleLeft,
  Trash2,
  Type,
  Variable,
  Wand2,
  Workflow,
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
    // Actions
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
    case 'confirm_dialog':
      return <HelpCircle className={className} />;
    case 'copy_clipboard':
      return <ClipboardCopy className={className} />;
    case 'emit_event':
      return <Radio className={className} />;
    case 'db_create_record':
      return <FilePlus2 className={className} />;
    case 'db_update_record':
      return <FilePenLine className={className} />;
    case 'db_delete_record':
      return <Trash2 className={className} />;
    case 'db_find_records':
      return <Search className={className} />;
    case 'call_workflow':
      return <Workflow className={className} />;
    // Logic
    case 'if_else':
      return <GitBranch className={className} />;
    case 'choice_branch':
      return <Split className={className} />;
    case 'repeat_loop':
      return <Repeat className={className} />;
    case 'while_loop':
      return <Repeat2 className={className} />;
    case 'for_each':
      return <ListChecks className={className} />;
    case 'try_catch':
      return <ShieldAlert className={className} />;
    case 'multi_condition':
      return <Layers className={className} />;
    case 'break_continue':
      return <CornerUpLeft className={className} />;
    case 'return_value':
      return <CornerDownRight className={className} />;
    case 'stop_flow':
      return <OctagonX className={className} />;
    case 'compare':
      return <CheckCircle2 className={className} />;
    // Data
    case 'user_input':
      return <TextCursorInput className={className} />;
    case 'set_variable':
      return <Variable className={className} />;
    case 'math_calc':
      return <Calculator className={className} />;
    case 'advanced_math':
      return <Sigma className={className} />;
    case 'format_text':
      return <Type className={className} />;
    case 'string_ops':
      return <Wand2 className={className} />;
    case 'int_ops':
      return <Hash className={className} />;
    case 'list_append':
      return <ListPlus className={className} />;
    case 'list_ops':
      return <ListFilter className={className} />;
    case 'transform_json':
      return <Braces className={className} />;
    case 'json_ops':
      return <FileJson2 className={className} />;
    case 'regex_extract':
      return <Regex className={className} />;
    case 'date_calc':
      return <CalendarPlus className={className} />;
    case 'map_lookup':
      return <KeyRound className={className} />;
    case 'boolean_ops':
      return <ToggleLeft className={className} />;
    // Tools
    case 'generate_id':
      return <Fingerprint className={className} />;
    case 'timestamp':
      return <CalendarClock className={className} />;
    case 'random_value':
      return <Dice5 className={className} />;
    case 'hash_encode':
      return <Lock className={className} />;
    case 'type_convert':
      return <ArrowLeftRight className={className} />;
    case 'validate_value':
      return <ShieldCheck className={className} />;
    case 'comment_note':
      return <StickyNote className={className} />;
    default:
      return <Variable className={className} />;
  }
}
