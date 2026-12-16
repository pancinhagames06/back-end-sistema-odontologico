import { CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Company } from '../../companies/entities/company.entity';
import { User } from './user.entity';

/**
 * Vínculo usuário ↔ clínica (decisão D13). Nesta versão cada admin/dentista tem exatamente um
 * vínculo; a tabela permite vários no futuro sem mudar o contrato da API. É daqui que o servidor
 * resolve a clínica ativa da requisição — nunca de um company_id enviado pelo cliente.
 */
@Entity({ name: 'user_companies' })
@Index('idx_user_companies_company', ['companyId'])
export class UserCompany {
  @PrimaryColumn({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @PrimaryColumn({ name: 'company_id', type: 'char', length: 36 })
  companyId: string;

  @ManyToOne(() => User, (user) => user.memberships, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_user_companies_user' })
  user: User;

  @ManyToOne(() => Company, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'company_id', foreignKeyConstraintName: 'fk_user_companies_company' })
  company: Company;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt: Date;
}
