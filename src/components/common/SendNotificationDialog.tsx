/**
 * SendNotificationDialog — reusable dialog for manual SMS / WhatsApp sending.
 * Used from PatientDetailPage and the Result approval flow.
 */
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { MessageSquare, MessageCircle, Send, Paperclip, Loader2 } from 'lucide-react';
import { sendSms, sendWhatsApp, SMS_TEMPLATE, WA_TEMPLATE } from '@/lib/notificationService';
import { useAuth } from '@/contexts/AuthContext';

export type NotifChannel = 'sms' | 'whatsapp';

interface Props {
  open:         boolean;
  onClose:      () => void;
  channel:      NotifChannel;
  patientId:    string;
  patientName:  string;
  phone:        string;
  orderId?:     string;
  /** Optional pre-generated PDF URL for WhatsApp attachment */
  pdfUrl?:      string;
  onSent?:      () => void;
}

export default function SendNotificationDialog({
  open, onClose, channel, patientId, patientName, phone, orderId, pdfUrl, onSent,
}: Props) {
  const { profile } = useAuth();

  const defaultMsg = channel === 'sms'
    ? SMS_TEMPLATE
    : WA_TEMPLATE(patientName);

  const [editPhone, setEditPhone] = useState(phone);
  const [message,   setMessage]   = useState(defaultMsg);
  const [sending,   setSending]   = useState(false);

  const isSms = channel === 'sms';
  const Icon  = isSms ? MessageSquare : MessageCircle;
  const title = isSms ? 'Send SMS' : 'Send WhatsApp';
  const accentCls = isSms
    ? 'text-primary bg-primary/10'
    : 'text-green-700 bg-green-100 dark:bg-green-900/30 dark:text-green-400';

  const handleSend = async () => {
    if (!editPhone.trim()) { toast.error('Phone number is required.'); return; }
    if (!message.trim())   { toast.error('Message cannot be empty.');   return; }

    setSending(true);
    try {
      let result;
      if (isSms) {
        result = await sendSms({
          patient_id: patientId,
          order_id:   orderId,
          phone:      editPhone.trim(),
          message:    message.trim(),
          sent_by:    profile?.id,
        });
      } else {
        result = await sendWhatsApp({
          patient_id:   patientId,
          patient_name: patientName,
          order_id:     orderId,
          phone:        editPhone.trim(),
          message:      message.trim(),
          sent_by:      profile?.id,
          pdf_url:      pdfUrl,
        });
      }

      if (result.success) {
        toast.success(`${isSms ? 'SMS' : 'WhatsApp'} sent successfully to ${editPhone.trim()}.`);
        onSent?.();
        onClose();
      } else {
        toast.error(`Failed to send: ${result.error ?? 'Unknown error'}`);
      }
    } finally {
      setSending(false);
    }
  };

  const handleOpenChange = (v: boolean) => { if (!v && !sending) onClose(); };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${accentCls}`}>
              <Icon className="w-4 h-4" />
            </span>
            {title}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Patient info strip */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/50 border border-border text-sm">
            <span className="font-medium truncate flex-1 min-w-0">{patientName}</span>
            {orderId && <Badge variant="secondary" className="text-xs shrink-0">Order linked</Badge>}
          </div>

          {/* Phone */}
          <div className="space-y-1.5">
            <Label htmlFor="notif-phone">Phone Number</Label>
            <Input
              id="notif-phone"
              value={editPhone}
              onChange={e => setEditPhone(e.target.value)}
              placeholder="+255 700 000 000"
            />
          </div>

          {/* Message */}
          <div className="space-y-1.5">
            <Label htmlFor="notif-msg">Message</Label>
            <Textarea
              id="notif-msg"
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Type your message…"
            />
            <p className="text-xs text-muted-foreground text-right">{message.length} chars</p>
          </div>

          {/* PDF attachment info (WhatsApp only) */}
          {!isSms && pdfUrl && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-sm text-blue-700 dark:text-blue-400">
              <Paperclip className="w-4 h-4 shrink-0" />
              <span>PDF report will be attached automatically.</span>
            </div>
          )}
          {!isSms && !pdfUrl && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-muted/50 border border-border text-xs text-muted-foreground">
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span>No PDF available — message only will be sent.</span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending} className="gap-2">
            {sending
              ? <><Loader2 className="w-4 h-4 animate-spin" />Sending…</>
              : <><Send className="w-4 h-4" />Send {isSms ? 'SMS' : 'WhatsApp'}</>
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
