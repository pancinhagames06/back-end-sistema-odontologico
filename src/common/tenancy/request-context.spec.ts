import { UserRole } from '../../modules/users/entities/user.entity';
import { MissingRequestContextError, RequestContextStore, type RequestContext } from './request-context';

const ctx = (companyId: string | null): RequestContext => ({
  userId: 'u1',
  role: companyId ? UserRole.Dentist : UserRole.Client,
  companyId,
  patientIds: companyId ? [] : ['p1'],
});

describe('RequestContextStore', () => {
  it('sem escopo não há contexto', () => {
    expect(RequestContextStore.get()).toBeUndefined();
    expect(() => RequestContextStore.require()).toThrow(MissingRequestContextError);
  });

  it('run disponibiliza o contexto e ele é imutável', () => {
    RequestContextStore.run(ctx('c1'), () => {
      const current = RequestContextStore.require();
      expect(current.companyId).toBe('c1');
      expect(Object.isFrozen(current)).toBe(true);
      expect(() => {
        (current as { companyId: string }).companyId = 'c2';
      }).toThrow(TypeError);
    });
  });

  it('enter + set: definido uma única vez por requisição', () => {
    RequestContextStore.enter(() => {
      expect(RequestContextStore.get()).toBeUndefined();
      RequestContextStore.set(ctx('c1'));
      expect(RequestContextStore.requireCompanyId()).toBe('c1');
      expect(() => RequestContextStore.set(ctx('c2'))).toThrow('já foi definido');
      expect(RequestContextStore.requireCompanyId()).toBe('c1');
    });
  });

  it('set fora de um escopo falha', () => {
    expect(() => RequestContextStore.set(ctx('c1'))).toThrow(MissingRequestContextError);
  });

  it('cliente não tem clínica', () => {
    RequestContextStore.run(ctx(null), () => {
      expect(() => RequestContextStore.requireCompanyId()).toThrow(MissingRequestContextError);
      expect(RequestContextStore.require().patientIds).toEqual(['p1']);
    });
  });

  it('escopos aninhados/paralelos não se misturam', async () => {
    const results = await Promise.all(
      ['a', 'b', 'c'].map((id) =>
        RequestContextStore.run(ctx(id), async () => {
          await new Promise((resolve) => setTimeout(resolve, Math.random() * 10));
          return RequestContextStore.requireCompanyId();
        }),
      ),
    );
    expect(results).toEqual(['a', 'b', 'c']);
  });
});
