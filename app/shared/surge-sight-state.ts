import {z} from 'zod';
export const surgeSightChoice=z.object({sourceId:z.string().uuid(),lineOfSight:z.literal(true)});
