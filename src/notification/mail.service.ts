import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { type ServerConfig } from '../config/configuration';

/** Sends emails over SMTP; without a host they're only written to the log. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: nodemailer.Transporter | null;
  private readonly from: string;

  constructor(config: ConfigService<ServerConfig>) {
    const mail = config.get('mail', { infer: true })!;
    this.from = mail.from;
    this.transport = mail.host
      ? nodemailer.createTransport({
          host: mail.host,
          port: mail.port,
          secure: mail.port === 465,
          auth: mail.user
            ? { user: mail.user, pass: mail.password }
            : undefined,
        })
      : null;
  }

  /** Never throws: a failed email doesn't undo what it was about. */
  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.transport) {
      this.logger.log(`(not sent, no SMTP_HOST) to ${to}: ${subject}`);
      return;
    }
    try {
      await this.transport.sendMail({ from: this.from, to, subject, text });
    } catch (error) {
      this.logger.warn(`Email to ${to} failed: ${String(error)}`);
    }
  }
}
