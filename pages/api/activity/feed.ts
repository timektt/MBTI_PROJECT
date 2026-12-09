import { NextApiRequest, NextApiResponse } from "next"
import { prisma } from "@/lib/prisma"
import { isCloudApiReady, sendAccountRuntimeHeld } from "@/lib/account-runtime";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  if (!isCloudApiReady()) return sendAccountRuntimeHeld(res);

  const feed = await prisma.activity.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      user: { select: { name: true, image: true } },
      card: { select: { id: true, title: true } },
    },
  })

  res.status(200).json(feed)
}
