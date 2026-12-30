import { isAdmin } from "../is-admin";

/**
 * Kontak pengingat tagihan dari env WA_CONTACTS ("Nama:62812...,Nama:62813...").
 * Nomor tidak ditaruh di kode klien agar tidak terbaca pengunjung.
 */
export async function GET(request: Request) {
  if (!(await isAdmin(request))) {
    return Response.json({ error: "Khusus admin." }, { status: 403 });
  }

  const contacts = (process.env.WA_CONTACTS ?? "")
    .split(",")
    .map((entry) => {
      const [name, phone] = entry.split(":");
      return {
        name: name?.trim() ?? "",
        phone: phone?.replace(/\D/g, "") ?? "",
      };
    })
    .filter((contact) => contact.name && contact.phone);

  return Response.json({ contacts });
}
